const { Project, buildDefaultStages, LIFECYCLE_STAGE_NAMES } = require('../models/Project');
const { Task } = require('../models/Task');
const { User } = require('../models/User');
const Repository = require('../models/Repository');
const { getAuthorizedProjectFilter, canManageProject, canAccessProject } = require('../middleware/auth');
const { callGemini } = require('../services/geminiService');
const { logActivity } = require('../utils/activityLogger');
const { createAndEmitNotification } = require('../socket/socketHandler');

async function buildUserContext(user) {
  const projects = await Project.find(getAuthorizedProjectFilter(user))
    .populate('projectManager', 'name email role')
    .populate('teamMembers', 'name email role')
    .sort({ createdAt: -1 });

  const projectIds = projects.map((p) => p._id);
  const tasks = await Task.find({ projectId: { $in: projectIds } })
    .populate('projectId', 'name projectId')
    .populate('assignedTo', 'name email')
    .sort({ dueDate: 1 });

  const now = new Date();
  const delayedProjects = projects
    .filter((p) => p.status !== 'Completed' && p.expectedEndDate && new Date(p.expectedEndDate) < now)
    .map((p) => ({
      _id: p._id,
      projectId: p.projectId,
      name: p.name,
      delayedDays: Math.max(1, Math.ceil((now - new Date(p.expectedEndDate)) / 86400000)),
      progress: p.progress,
    }));

  return { projects, tasks, delayedProjects, now };
}

function summarizeContextForPrompt({ projects, tasks, delayedProjects, user }) {
  return JSON.stringify(
    {
      currentUser: { name: user.name, role: user.role },
      totalProjects: projects.length,
      delayedProjects,
      projects: projects.map((p) => ({
        id: p.projectId,
        name: p.name,
        status: p.status,
        priority: p.priority,
        progress: p.progress,
        quotation: p.quotation,
        expectedEndDate: p.expectedEndDate,
      })),
      tasks: tasks.slice(0, 30).map((t) => ({
        id: t.taskId,
        title: t.title,
        project: t.projectId?.name,
        assignedTo: t.assignedTo?.name || 'Unassigned',
        status: t.status,
        priority: t.priority,
        dueDate: t.dueDate,
      })),
    },
    null,
    2
  );
}

/* ---------- Deterministic NLP Helpers for Spoken Details ---------- */

function parseRelativeDate(text, fallbackDays = 30) {
  const lower = text.toLowerCase();
  const isoMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    const parsed = new Date(isoMatch[1]);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }

  if (lower.includes('today')) {
    const d = new Date();
    d.setHours(23, 59, 0, 0);
    return d;
  }
  if (lower.includes('tomorrow')) {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d;
  }

  const inDaysMatch = lower.match(/\b(?:in|after|next)\s+(\d+)\s*(day|days|week|weeks|month|months)\b/);
  if (inDaysMatch) {
    const num = Number(inDaysMatch[1]);
    const unit = inDaysMatch[2];
    const d = new Date();
    if (unit.startsWith('week')) d.setDate(d.getDate() + num * 7);
    else if (unit.startsWith('month')) d.setMonth(d.getMonth() + num);
    else d.setDate(d.getDate() + num);
    return d;
  }

  const d = new Date();
  d.setDate(d.getDate() + fallbackDays);
  return d;
}

function extractPriority(text, fallback = 'Medium') {
  const lower = text.toLowerCase();
  if (/\bcritical\b|\burgent\b/.test(lower)) return 'Critical';
  if (/\bhigh\b/.test(lower)) return 'High';
  if (/\blow\b/.test(lower)) return 'Low';
  if (/\bmedium\b|\bnormal\b/.test(lower)) return 'Medium';
  return fallback;
}

function extractProjectStatus(text, fallback = 'Planning') {
  const lower = text.toLowerCase();
  if (/in[\s-]?progress|active|started|working/.test(lower)) return 'In Progress';
  if (/completed|complete|done|finished/.test(lower)) return 'Completed';
  if (/on[\s-]?hold|paused/.test(lower)) return 'On Hold';
  if (/not[\s-]?started/.test(lower)) return 'Not Started';
  if (/planning|planned/.test(lower)) return 'Planning';
  return fallback;
}

function extractQuotation(text) {
  const lower = text.toLowerCase();
  const amountMatch =
    lower.match(/quotation(?:\s+(?:of|is|amount|to))?\s*[:=-]?\s*\$?₹?€?£?([\d,]+(?:\.\d{1,2})?)/i) ||
    lower.match(/budget(?:\s+(?:of|is|to))?\s*[:=-]?\s*\$?₹?€?£?([\d,]+(?:\.\d{1,2})?)/i) ||
    lower.match(/price(?:\s+(?:of|is|to))?\s*[:=-]?\s*\$?₹?€?£?([\d,]+(?:\.\d{1,2})?)/i) ||
    lower.match(/\bto\s*\$?₹?€?£?([\d,]+(?:\.\d{1,2})?)\s*(?:usd|dollars?|inr|rupees?|rs\.?|eur|euros?|gbp|pounds?)?\b/i) ||
    lower.match(/\$?₹?€?£?([\d,]+(?:\.\d{1,2})?)\s*(?:usd|dollars?|inr|rupees?|rs\.?|eur|euros?|gbp|pounds?)\b/i);

  let amount = 0;
  if (amountMatch) {
    amount = Number(amountMatch[1].replace(/,/g, '')) || 0;
  }

  let currency = 'USD';
  if (/\binr\b|\brupees?\b|\brs\.?\b|₹/i.test(text)) currency = 'INR';
  else if (/\beur\b|\beuros?\b|€/i.test(text)) currency = 'EUR';
  else if (/\bgbp\b|\bpounds?\b|£/i.test(text)) currency = 'GBP';
  else if (/\busd\b|\bdollars?\b|\$/i.test(text)) currency = 'USD';

  let status = 'Draft';
  if (/\bapproved\b/.test(lower)) status = 'Approved';
  else if (/\bsent\b/.test(lower)) status = 'Sent';
  else if (/\brejected\b/.test(lower)) status = 'Rejected';

  return { amount, currency, status };
}

function extractSegment(text, keywordRegex) {
  const match = text.match(keywordRegex);
  if (!match || !match[1]) return '';
  return match[1]
    .replace(/[,.;]+$/, '')
    .trim();
}

function findMatchingProject(text, projects) {
  const lower = text.toLowerCase();
  const sorted = [...projects].sort((a, b) => b.name.length - a.name.length);
  return sorted.find(
    (p) => lower.includes(p.name.toLowerCase()) || lower.includes(p.projectId.toLowerCase())
  );
}

/* ---------- Main Actionable Voice Command Handler ---------- */

async function handleVoiceCommand(req, res, next) {
  try {
    const { transcript = '', confirmed = false } = req.body;
    const raw = String(transcript).trim();
    const cmd = raw.toLowerCase();

    if (!cmd) {
      return res.status(400).json({ message: 'Voice command transcript is required.' });
    }

    const { projects, tasks, delayedProjects, now } = await buildUserContext(req.user);

    // Explicit guard for destructive operations
    if (
      (cmd.includes('delete') || cmd.includes('remove') || cmd.includes('change role')) &&
      !confirmed
    ) {
      return res.json({
        replyText:
          'For safety, deleting projects or changing user roles requires confirmation directly inside the workspace UI.',
        action: { type: 'CONFIRM_REQUIRED', route: null },
        requiresConfirmation: true,
      });
    }

    // 1. ACTION: CREATE PROJECT WITH SPOKEN DETAILS
    const isCreateProject =
      /(?:create|add|start|make|new)\s+(?:a\s+)?(?:new\s+)?project\b/i.test(raw);
    if (isCreateProject) {
      if (req.user.role !== 'Admin') {
        return res.json({
          replyText: 'Only the Admin account can create new projects.',
          action: { type: 'NONE', route: null },
        });
      }

      // Extract name after "project", "called", or "named"
      const nameMatch = raw.match(
        /project\s+(?:called|named)?\s*([^,.;]+?)(?=\s+(?:category|priority|status|quotation|budget|price|due|description|desc|objectives|tech|stack|with)\b|[,.;]|$)/i
      );
      const projectName = nameMatch ? nameMatch[1].trim() : '';

      // If no project name was spoken, open the full-page creation form
      if (!projectName || projectName.length < 2) {
        return res.json({
          replyText:
            'Opening the Create Project page. Or you can say: Create project Inventory App, category Web App, priority High, quotation 25000 USD, due in 30 days.',
          action: { type: 'NAVIGATE', route: '/projects/new' },
        });
      }

      const category =
        extractSegment(
          raw,
          /category\s+(?:is\s+)?([^,.;]+?)(?=\s+(?:priority|status|quotation|budget|due|description|desc|tech|stack)\b|[,.;]|$)/i
        ) || 'Web Application';

      const description =
        extractSegment(
          raw,
          /(?:description|desc|about|for)\s+(?:is\s+)?([^.;]+?)(?=\s+(?:category|priority|status|quotation|budget|due|tech|stack|objectives)\b|$)/i
        ) || `${projectName} created via voice command.`;

      const techRaw = extractSegment(
        raw,
        /(?:tech(?:nology)?(?:\s+stack)?|stack)\s+(?:is\s+)?([^.;]+?)(?=\s+(?:category|priority|status|quotation|budget|due|description|desc)\b|$)/i
      );
      const technologies = techRaw
        ? techRaw.split(/,| and /i).map((t) => t.trim()).filter(Boolean)
        : ['React', 'Node.js', 'MongoDB'];

      const priority = extractPriority(raw, 'Medium');
      const status = extractProjectStatus(raw, 'Planning');
      const quotationParsed = extractQuotation(raw);
      const startDate = new Date();
      const expectedEndDate = parseRelativeDate(raw, 30);

      const newProject = await Project.create({
        name: projectName,
        description,
        category,
        technologies,
        startDate,
        expectedEndDate,
        projectManager: req.user._id,
        teamMembers: [req.user._id],
        priority,
        status,
        quotation: {
          amount: quotationParsed.amount,
          currency: quotationParsed.currency,
          status: quotationParsed.status,
          referenceId: `QT-${Date.now().toString().slice(-6)}`,
          notes: 'Added via voice command.',
        },
        stages: buildDefaultStages(startDate, expectedEndDate, req.user._id),
        createdBy: req.user._id,
      });

      await Repository.create({
        projectId: newProject._id,
        repositoryName: `${newProject.name} Repository`,
        storageLocation: `repositories/${newProject._id}`,
        uploadedBy: req.user._id,
      });

      await logActivity({
        user: req.user,
        projectId: newProject._id,
        action: 'project_created',
        description: `Voice command created project "${newProject.name}" (${newProject.projectId})`,
      });

      const quoteMsg =
        quotationParsed.amount > 0
          ? ` with quotation ${quotationParsed.currency} ${quotationParsed.amount.toLocaleString()} (${quotationParsed.status})`
          : '';

      return res.json({
        replyText: `Done! Created project "${newProject.name}" (${newProject.projectId}), ${priority} priority, ${status}${quoteMsg}. Opening the project now.`,
        action: { type: 'MUTATED_NAVIGATE', route: `/projects/${newProject._id}`, refresh: true },
        data: { project: newProject },
      });
    }

    // 2. ACTION: CREATE TASK WITH SPOKEN DETAILS
    const isCreateTask =
      /(?:create|add|make|new)\s+(?:a\s+)?(?:new\s+)?task\b/i.test(raw);
    if (isCreateTask) {
      if (req.user.role !== 'Admin') {
        return res.json({
          replyText: 'Only the Admin account can create new tasks.',
          action: { type: 'NONE', route: null },
        });
      }

      const titleMatch = raw.match(
        /task\s+(?:called|named)?\s*([^,.;]+?)(?=\s+(?:for|in|project|priority|status|due|assign|assigned)\b|[,.;]|$)/i
      );
      const taskTitle = titleMatch ? titleMatch[1].trim() : '';

      if (!taskTitle || taskTitle.length < 2) {
        return res.json({
          replyText:
            'Opening Tasks. Or say: Create task Design Login UI for Inventory App priority High due in 5 days.',
          action: { type: 'NAVIGATE', route: '/tasks?create=true' },
        });
      }

      const matchedProject = findMatchingProject(raw, projects) || projects[0];
      if (!matchedProject) {
        return res.json({
          replyText: 'No project exists yet. Please create a project first before adding a task.',
          action: { type: 'NAVIGATE', route: '/projects/new' },
        });
      }

      const priority = extractPriority(raw, 'Medium');
      const dueDate = parseRelativeDate(raw, 7);

      const newTask = await Task.create({
        title: taskTitle,
        description: `Created via voice command for ${matchedProject.name}.`,
        projectId: matchedProject._id,
        assignedTo: req.user._id,
        startDate: new Date(),
        dueDate,
        priority,
        status: 'To Do',
        createdBy: req.user._id,
      });

      await logActivity({
        user: req.user,
        projectId: matchedProject._id,
        action: 'task_created',
        description: `Voice command created task "${newTask.title}" (${newTask.taskId})`,
      });

      return res.json({
        replyText: `Done! Created task "${newTask.title}" in project "${matchedProject.name}" with ${priority} priority, due ${dueDate.toLocaleDateString()}.`,
        action: { type: 'MUTATED_NAVIGATE', route: '/tasks', refresh: true },
        data: { task: newTask },
      });
    }

    // 3. ACTION: UPDATE PROJECT QUOTATION BY VOICE
    if (/update|set|change/.test(cmd) && (cmd.includes('quotation') || cmd.includes('budget'))) {
      if (req.user.role !== 'Admin') {
        return res.json({
          replyText: 'Only the Admin account can update project quotations.',
          action: { type: 'NONE', route: null },
        });
      }

      const matchedProject = findMatchingProject(raw, projects) || projects[0];
      if (!matchedProject) {
        return res.json({
          replyText: 'No project found to update quotation.',
          action: { type: 'NAVIGATE', route: '/projects' },
        });
      }

      const q = extractQuotation(raw);
      matchedProject.quotation = {
        ...matchedProject.quotation,
        amount: q.amount > 0 ? q.amount : matchedProject.quotation?.amount || 0,
        currency: q.currency || matchedProject.quotation?.currency || 'USD',
        status: /\b(approved|sent|rejected|draft)\b/i.test(raw)
          ? q.status
          : matchedProject.quotation?.status || 'Draft',
        referenceId: matchedProject.quotation?.referenceId || `QT-${Date.now().toString().slice(-6)}`,
      };
      await matchedProject.save();

      await logActivity({
        user: req.user,
        projectId: matchedProject._id,
        action: 'project_updated',
        description: `Voice command updated quotation for "${matchedProject.name}" to ${matchedProject.quotation.currency} ${matchedProject.quotation.amount}`,
      });

      return res.json({
        replyText: `Done! Updated quotation for "${matchedProject.name}" to ${matchedProject.quotation.currency} ${matchedProject.quotation.amount.toLocaleString()} (${matchedProject.quotation.status}).`,
        action: { type: 'MUTATED_NAVIGATE', route: `/projects/${matchedProject._id}`, refresh: true },
      });
    }

    // 4. ACTION: ADD PROJECT NOTE BY VOICE
    if (cmd.startsWith('add note') || cmd.includes('add a note')) {
      const matchedProject = findMatchingProject(raw, projects) || projects[0];
      if (!matchedProject) {
        return res.json({
          replyText: 'No project found to add a note.',
          action: { type: 'NAVIGATE', route: '/projects' },
        });
      }
      const noteText = raw
        .replace(/^(?:please\s+)?add\s+(?:a\s+)?note\s+/i, '')
        .replace(new RegExp(`\\s+(?:to|for|in|on)\\s+${matchedProject.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), '')
        .trim();

      if (!noteText) {
        return res.json({
          replyText: 'Please tell me the note text to add.',
          action: { type: 'NONE', route: null },
        });
      }

      matchedProject.notes.unshift({
        text: noteText,
        author: req.user._id,
        authorName: req.user.name,
      });
      await matchedProject.save();

      return res.json({
        replyText: `Done! Added note to "${matchedProject.name}".`,
        action: { type: 'MUTATED_NAVIGATE', route: `/projects/${matchedProject._id}`, refresh: true },
      });
    }

    // 5. ACTION: UPDATE PROJECT STAGE BY VOICE
    if (cmd.includes('stage') && (cmd.includes('complete') || cmd.includes('progress') || cmd.includes('update') || cmd.includes('mark'))) {
      const matchedProject = findMatchingProject(raw, projects) || projects[0];
      if (!matchedProject) {
        return res.json({
          replyText: 'No project found to update stage.',
          action: { type: 'NAVIGATE', route: '/projects' },
        });
      }
      const matchedStage = matchedProject.stages.find((s) =>
        cmd.includes(s.name.toLowerCase())
      );
      if (!matchedStage) {
        return res.json({
          replyText: `Please specify one of the lifecycle stages for ${matchedProject.name}, such as Development, Testing, or Deployment.`,
          action: { type: 'NAVIGATE', route: `/projects/${matchedProject._id}` },
        });
      }

      const pctMatch = raw.match(/(\d{1,3})\s*(?:%|percent)/i);
      if (cmd.includes('complete') || cmd.includes('done')) {
        matchedStage.status = 'Completed';
        matchedStage.progress = 100;
        matchedStage.completionDate = new Date();
      } else if (cmd.includes('delay')) {
        matchedStage.status = 'Delayed';
      } else if (pctMatch) {
        matchedStage.progress = Math.max(0, Math.min(100, Number(pctMatch[1])));
        matchedStage.status = matchedStage.progress === 100 ? 'Completed' : 'In Progress';
      } else {
        matchedStage.status = 'In Progress';
      }

      await matchedProject.save();
      return res.json({
        replyText: `Done! Updated stage "${matchedStage.name}" in "${matchedProject.name}" to ${matchedStage.status} (${matchedStage.progress}%). Overall project progress is now ${matchedProject.progress}%.`,
        action: { type: 'MUTATED_NAVIGATE', route: `/projects/${matchedProject._id}`, refresh: true },
      });
    }

    // 6. ACTION: UPDATE PROJECT STATUS BY VOICE
    if (
      (cmd.includes('mark project') || cmd.includes('set project') || cmd.includes('update project')) &&
      (cmd.includes('status') || cmd.includes('completed') || cmd.includes('in progress') || cmd.includes('on hold'))
    ) {
      if (!canManageProject(req.user, projects[0])) {
        return res.json({
          replyText: 'Only the Admin can update project status.',
          action: { type: 'NONE', route: null },
        });
      }
      const matchedProject = findMatchingProject(raw, projects) || projects[0];
      if (!matchedProject) {
        return res.json({
          replyText: 'No project found to update.',
          action: { type: 'NAVIGATE', route: '/projects' },
        });
      }
      const newStatus = extractProjectStatus(raw, matchedProject.status);
      matchedProject.status = newStatus;
      await matchedProject.save();

      return res.json({
        replyText: `Done! Updated "${matchedProject.name}" status to ${newStatus}.`,
        action: { type: 'MUTATED_NAVIGATE', route: `/projects/${matchedProject._id}`, refresh: true },
      });
    }

    // 7. ACTION: MARK TASK COMPLETED
    if (cmd.includes('mark') && cmd.includes('task') && cmd.includes('completed')) {
      const targetTask =
        tasks.find((t) => cmd.includes(t.title.toLowerCase()) && t.status !== 'Completed') ||
        tasks.find(
          (t) =>
            t.status !== 'Completed' &&
            (req.user.role === 'Admin' || t.assignedTo?._id?.toString() === req.user._id.toString())
        );

      if (!targetTask) {
        return res.json({
          replyText: 'No pending task found to mark as completed.',
          action: { type: 'NAVIGATE', route: '/tasks' },
        });
      }
      targetTask.status = 'Completed';
      targetTask.progress = 100;
      await targetTask.save();

      return res.json({
        replyText: `Done! Marked task "${targetTask.title}" as completed.`,
        action: { type: 'MUTATED_NAVIGATE', route: '/tasks', refresh: true },
      });
    }

    // 8. ACTION: ADD DEVELOPER BY VOICE
    if (/(?:add|create|invite)\s+(?:a\s+)?(?:new\s+)?developer\b/i.test(raw)) {
      if (req.user.role !== 'Admin') {
        return res.json({
          replyText: 'Only the Admin account can add developers.',
          action: { type: 'NONE', route: null },
        });
      }
      const emailMatch = raw.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
      const nameMatch = raw.match(
        /developer\s+(?:called|named)?\s*([^,.;]+?)(?=\s+(?:email|mail|with)\b|[,.;]|$)/i
      );
      if (!emailMatch || !nameMatch) {
        return res.json({
          replyText:
            'Opening Team page. Or say: Add developer John Doe email john@company.com.',
          action: { type: 'NAVIGATE', route: '/team' },
        });
      }
      const devEmail = emailMatch[0].toLowerCase();
      const devName = nameMatch[1].trim();
      const exists = await User.findOne({ email: devEmail });
      if (exists) {
        return res.json({
          replyText: `A user with email ${devEmail} already exists.`,
          action: { type: 'NAVIGATE', route: '/team' },
        });
      }
      await User.create({
        name: devName,
        email: devEmail,
        password: 'Password@123',
        role: 'Developer',
        jobTitle: 'Software Developer',
        department: 'Engineering',
        invitedBy: req.user._id,
        mustChangePassword: true,
      });
      return res.json({
        replyText: `Done! Added developer ${devName} (${devEmail}) with temporary password Password@123.`,
        action: { type: 'MUTATED_NAVIGATE', route: '/team', refresh: true },
      });
    }

    // 9. NAVIGATION COMMANDS
    if (cmd.includes('go to dashboard') || cmd === 'dashboard' || cmd.includes('open dashboard')) {
      return res.json({
        replyText: 'Opening the Dashboard.',
        action: { type: 'NAVIGATE', route: '/dashboard' },
      });
    }
    if (cmd.includes('open task') || cmd.includes('go to tasks')) {
      return res.json({
        replyText: 'Opening Tasks.',
        action: { type: 'NAVIGATE', route: '/tasks' },
      });
    }
    if (cmd.includes('open team') || cmd.includes('go to team')) {
      return res.json({
        replyText: 'Opening Team.',
        action: { type: 'NAVIGATE', route: '/team' },
      });
    }
    if (cmd.includes('open settings') || cmd.includes('go to settings')) {
      return res.json({
        replyText: 'Opening Settings.',
        action: { type: 'NAVIGATE', route: '/settings' },
      });
    }
    if (cmd.includes('show all') && cmd.includes('project')) {
      return res.json({
        replyText: `Showing all ${projects.length} projects.`,
        action: { type: 'NAVIGATE', route: '/projects' },
      });
    }
    if (cmd.includes('open project')) {
      const matched = findMatchingProject(raw, projects) || projects[0];
      if (!matched) {
        return res.json({ replyText: 'No projects created yet.', action: { type: 'NAVIGATE', route: '/projects/new' } });
      }
      return res.json({
        replyText: `Opening ${matched.name}.`,
        action: { type: 'NAVIGATE', route: `/projects/${matched._id}` },
      });
    }

    // 10. LIVE READ QUERIES
    if (cmd.includes('delayed') || cmd.includes('overdue')) {
      if (delayedProjects.length === 0) {
        return res.json({
          replyText: 'No projects are currently delayed.',
          action: { type: 'NAVIGATE', route: '/projects' },
        });
      }
      return res.json({
        replyText: `${delayedProjects.length} delayed project(s): ${delayedProjects
          .map((d) => `${d.name} (${d.delayedDays} days overdue)`)
          .join(', ')}.`,
        action: { type: 'NAVIGATE', route: '/projects?delayed=true' },
      });
    }

    if (cmd.includes('how many') && cmd.includes('project')) {
      const active = projects.filter((p) => p.status === 'In Progress').length;
      const completed = projects.filter((p) => p.status === 'Completed').length;
      return res.json({
        replyText: `You have ${projects.length} total projects: ${active} active, ${completed} completed, and ${delayedProjects.length} delayed.`,
        action: { type: 'NAVIGATE', route: '/projects' },
      });
    }

    if (cmd.includes('pending task')) {
      const pending = tasks.filter((t) => t.status !== 'Completed');
      return res.json({
        replyText: `You have ${pending.length} pending tasks${pending.length ? `: ${pending.slice(0, 3).map((t) => t.title).join(', ')}` : ''}.`,
        action: { type: 'NAVIGATE', route: '/tasks' },
      });
    }

    // 11. GEMINI FALLBACK (if configured)
    const geminiReply = await callGemini(
      `User voice command: "${raw}"\n\nLive ProjectHub data:\n${summarizeContextForPrompt({ projects, tasks, delayedProjects, user: req.user })}\n\nRespond concisely in 1-2 spoken sentences using only real facts above.`,
      'You are ProjectHub Voice Assistant.'
    );
    if (geminiReply) {
      return res.json({ replyText: geminiReply, action: { type: 'NONE', route: null } });
    }

    return res.json({
      replyText:
        'Try saying: "Create project Client Portal, priority High, quotation 25000 USD, due in 30 days" or "Create task Build Homepage for Client Portal due in 5 days".',
      action: { type: 'NONE', route: null },
    });
  } catch (err) {
    next(err);
  }
}

async function handleAiChat(req, res, next) {
  try {
    const { message = '', projectId = '' } = req.body;
    const prompt = String(message).trim();
    if (!prompt) {
      return res.status(400).json({ message: 'Please enter a question or request.' });
    }
    const { projects, tasks, delayedProjects } = await buildUserContext(req.user);
    const geminiAnswer = await callGemini(
      `Request: ${prompt}\n\nAuthorized ProjectHub Live Data:\n${summarizeContextForPrompt({
        projects: projectId ? projects.filter((p) => p._id.toString() === projectId) : projects,
        tasks: projectId ? tasks.filter((t) => t.projectId?._id?.toString() === projectId) : tasks,
        delayedProjects,
        user: req.user,
      })}`,
      'You are ProjectHub AI Assistant.'
    );
    if (geminiAnswer) return res.json({ reply: geminiAnswer, source: 'gemini' });

    return res.json({
      reply: `Workspace summary: ${projects.length} project(s), ${tasks.length} task(s), ${delayedProjects.length} delayed.`,
      source: 'analytics-engine',
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  handleVoiceCommand,
  handleAiChat,
};
