import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Search,
  Trash2,
  MessageSquare,
  Paperclip,
  Download,
  AlertTriangle,
  Calendar,
} from 'lucide-react';
import api, { buildAuthorizedDownloadUrl } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/Modal';
import LoadingSpinner from '../components/LoadingSpinner';
import SortableHeader from '../components/SortableHeader';
import {
  formatDate,
  formatDateTime,
  toDateInputValue,
  getPriorityBadgeClass,
  getStatusBadgeClass,
} from '../utils/formatters';

const KANBAN_STATUSES = ['To Do', 'In Progress', 'Under Review', 'Completed', 'Blocked'];

export default function TasksPage() {
  const { hasRole, user } = useAuth();
  const [searchParams] = useSearchParams();

  const [tasks, setTasks] = useState([]);
  const [projects, setProjects] = useState([]);
  const [team, setTeam] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState('list');
  const [sortConfig, setSortConfig] = useState({ key: 'dueDate', direction: 'asc' });

  const [filters, setFilters] = useState({
    search: '',
    projectId: '',
    status: searchParams.get('status') || '',
    priority: '',
    assignedTo: '',
    overdue: false,
  });

  const [createOpen, setCreateOpen] = useState(searchParams.get('create') === 'true');
  const [activeTask, setActiveTask] = useState(null);
  const [commentText, setCommentText] = useState('');
  const [draggedTaskId, setDraggedTaskId] = useState(null);

  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    projectId: '',
    assignedTo: '',
    startDate: new Date().toISOString().split('T')[0],
    dueDate: '',
    priority: 'Medium',
    status: 'To Do',
  });

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (filters.search.trim()) params.search = filters.search.trim();
      if (filters.projectId) params.projectId = filters.projectId;
      if (filters.status) params.status = filters.status;
      if (filters.priority) params.priority = filters.priority;
      if (filters.assignedTo) params.assignedTo = filters.assignedTo;
      if (filters.overdue) params.overdue = 'true';
      if (searchParams.get('dueToday') === 'true') params.dueToday = 'true';

      const { data } = await api.get('/tasks', { params });
      setTasks(data.tasks || []);
    } finally {
      setLoading(false);
    }
  }, [filters, searchParams]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    Promise.all([api.get('/projects'), api.get('/team')])
      .then(([projRes, teamRes]) => {
        const projList = projRes.data.projects || [];
        setProjects(projList);
        setTeam(teamRes.data.members || []);
        if (projList.length > 0) {
          setTaskForm((prev) => ({ ...prev, projectId: prev.projectId || projList[0]._id }));
        }
      })
      .catch(() => {});
  }, []);

  const handleCreateTask = async (e) => {
    e.preventDefault();
    try {
      await api.post('/tasks', taskForm);
      setCreateOpen(false);
      setTaskForm((prev) => ({ ...prev, title: '', description: '', dueDate: '' }));
      await loadTasks();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to create task.');
    }
  };

  const handleStatusChange = async (taskId, newStatus) => {
    try {
      const { data } = await api.put(`/tasks/${taskId}`, { status: newStatus });
      setTasks((prev) => prev.map((t) => (t._id === taskId ? data.task : t)));
      if (activeTask?._id === taskId) setActiveTask(data.task);
    } catch (err) {
      alert(err.response?.data?.message || 'Permission denied or update failed.');
    }
  };

  const handleProgressUpdate = async (taskId, progress) => {
    try {
      const { data } = await api.put(`/tasks/${taskId}`, { progress: Number(progress) });
      setTasks((prev) => prev.map((t) => (t._id === taskId ? data.task : t)));
      setActiveTask(data.task);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update progress.');
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentText.trim() || !activeTask) return;
    try {
      const { data } = await api.post(`/tasks/${activeTask._id}/comments`, { text: commentText });
      setActiveTask(data.task);
      setTasks((prev) => prev.map((t) => (t._id === activeTask._id ? data.task : t)));
      setCommentText('');
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to post comment.');
    }
  };

  const handleAttachmentUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !activeTask) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const { data } = await api.post(`/tasks/${activeTask._id}/attachments`, fd);
      setActiveTask(data.task);
      setTasks((prev) => prev.map((t) => (t._id === activeTask._id ? data.task : t)));
    } catch (err) {
      alert(err.response?.data?.message || 'Attachment upload failed.');
    }
  };

  const handleDeleteTask = async (taskId) => {
    if (!window.confirm('Delete this task?')) return;
    try {
      await api.delete(`/tasks/${taskId}`);
      setActiveTask(null);
      await loadTasks();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete task.');
    }
  };

  const handleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const sortedTasks = useMemo(() => {
    return [...tasks].sort((a, b) => {
      const dir = sortConfig.direction === 'asc' ? 1 : -1;
      let valA;
      let valB;
      switch (sortConfig.key) {
        case 'title':
          valA = a.title;
          valB = b.title;
          break;
        case 'project':
          valA = a.projectId?.name || '';
          valB = b.projectId?.name || '';
          break;
        case 'assignee':
          valA = a.assignedTo?.name || '';
          valB = b.assignedTo?.name || '';
          break;
        case 'dueDate':
          valA = a.dueDate ? new Date(a.dueDate).getTime() : 0;
          valB = b.dueDate ? new Date(b.dueDate).getTime() : 0;
          break;
        case 'priority':
          valA = a.priority;
          valB = b.priority;
          break;
        case 'status':
          valA = a.status;
          valB = b.status;
          break;
        case 'progress':
          valA = a.progress || 0;
          valB = b.progress || 0;
          break;
        default:
          return 0;
      }
      if (typeof valA === 'number' && typeof valB === 'number') return (valA - valB) * dir;
      return String(valA).localeCompare(String(valB), undefined, { numeric: true, sensitivity: 'base' }) * dir;
    });
  }, [tasks, sortConfig]);

  const canModifyTask = (task) => {
    if (hasRole('Admin')) return true;
    if (user?.role === 'Developer') {
      return !task.assignedTo || task.assignedTo._id === user._id || task.assignedTo === user._id;
    }
    return false;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Task Management</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Drag-and-drop Kanban board, deadline tracking, comments, and attachments.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-1 bg-white dark:bg-navy-900">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                viewMode === 'kanban' ? 'bg-indigo-600 text-white' : 'text-slate-500'
              }`}
            >
              Kanban
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                viewMode === 'list' ? 'bg-indigo-600 text-white' : 'text-slate-500'
              }`}
            >
              List
            </button>
          </div>

          {hasRole('Admin') && (
            <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary">
              <Plus className="w-4 h-4" />
              New Task
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="card-surface p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            placeholder="Search tasks..."
            className="input-field pl-10"
          />
        </div>

        <select
          value={filters.projectId}
          onChange={(e) => setFilters({ ...filters, projectId: e.target.value })}
          className="input-field"
        >
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p._id} value={p._id}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          value={filters.priority}
          onChange={(e) => setFilters({ ...filters, priority: e.target.value })}
          className="input-field"
        >
          <option value="">All Priorities</option>
          <option value="Low">Low</option>
          <option value="Medium">Medium</option>
          <option value="High">High</option>
          <option value="Critical">Critical</option>
        </select>

        <select
          value={filters.assignedTo}
          onChange={(e) => setFilters({ ...filters, assignedTo: e.target.value })}
          className="input-field"
        >
          <option value="">All Developers</option>
          {team.map((m) => (
            <option key={m._id} value={m._id}>
              {m.name}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={filters.overdue}
            onChange={(e) => setFilters({ ...filters, overdue: e.target.checked })}
            className="rounded text-rose-500"
          />
          <span>Overdue</span>
        </label>
      </div>

      {loading ? (
        <LoadingSpinner label="Loading tasks..." />
      ) : viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
          {KANBAN_STATUSES.map((status) => {
            const colTasks = tasks.filter((t) => t.status === status);
            return (
              <div
                key={status}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedTaskId) {
                    handleStatusChange(draggedTaskId, status);
                    setDraggedTaskId(null);
                  }
                }}
                className="card-surface p-3.5 min-h-[420px] flex flex-col gap-3 bg-slate-100/60 dark:bg-navy-900/60"
              >
                <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                  <span className="text-xs font-bold uppercase tracking-wider">{status}</span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200 dark:bg-slate-800">
                    {colTasks.length}
                  </span>
                </div>

                <div className="space-y-3 flex-1">
                  {colTasks.map((task) => (
                    <div
                      key={task._id}
                      draggable={canModifyTask(task)}
                      onDragStart={() => setDraggedTaskId(task._id)}
                      onClick={() => setActiveTask(task)}
                      className="p-3.5 rounded-xl bg-white dark:bg-navy-800 border border-slate-200 dark:border-slate-700/80 shadow-sm hover:border-indigo-500/50 cursor-pointer space-y-2.5 transition-all"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono text-indigo-500">{task.taskId}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getPriorityBadgeClass(task.priority)}`}>
                          {task.priority}
                        </span>
                      </div>

                      <h4 className="text-xs font-semibold leading-snug">{task.title}</h4>
                      <p className="text-[11px] text-slate-500 truncate">{task.projectId?.name}</p>

                      <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${task.progress || 0}%` }} />
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="truncate">{task.assignedTo?.name || 'Unassigned'}</span>
                        <span className={`flex items-center gap-1 ${task.isOverdue ? 'text-rose-500 font-semibold' : ''}`}>
                          {task.isOverdue && <AlertTriangle className="w-3 h-3" />}
                          {formatDate(task.dueDate)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <SortableHeader label="Task" sortKey="title" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Project" sortKey="project" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Assignee" sortKey="assignee" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Due Date" sortKey="dueDate" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Priority" sortKey="priority" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Status" sortKey="status" sortConfig={sortConfig} onSort={handleSort} />
                <SortableHeader label="Progress" sortKey="progress" sortConfig={sortConfig} onSort={handleSort} />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {sortedTasks.map((t) => (
                <tr
                  key={t._id}
                  onClick={() => setActiveTask(t)}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                >
                  <td className="px-4 py-3 font-semibold">{t.title}</td>
                  <td className="px-4 py-3 text-slate-500">{t.projectId?.name}</td>
                  <td className="px-4 py-3">{t.assignedTo?.name || 'Unassigned'}</td>
                  <td className={`px-4 py-3 ${t.isOverdue ? 'text-rose-600 font-semibold' : ''}`}>{formatDate(t.dueDate)}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] border ${getPriorityBadgeClass(t.priority)}`}>
                      {t.priority}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] border ${getStatusBadgeClass(t.status)}`}>
                      {t.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-semibold">{t.progress}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Task Modal */}
      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Create New Task">
        <form onSubmit={handleCreateTask} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Task Title *</label>
              <input
                type="text"
                required
                value={taskForm.title}
                onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                className="input-field"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Description</label>
              <textarea
                rows={3}
                value={taskForm.description}
                onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Project *</label>
              <select
                required
                value={taskForm.projectId}
                onChange={(e) => setTaskForm({ ...taskForm, projectId: e.target.value })}
                className="input-field"
              >
                {projects.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Assign Developer</label>
              <select
                value={taskForm.assignedTo}
                onChange={(e) => setTaskForm({ ...taskForm, assignedTo: e.target.value })}
                className="input-field"
              >
                <option value="">Unassigned</option>
                {team.map((m) => (
                  <option key={m._id} value={m._id}>
                    {m.name} ({m.role})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Start Date</label>
              <input
                type="date"
                value={taskForm.startDate}
                onChange={(e) => setTaskForm({ ...taskForm, startDate: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Due Date *</label>
              <input
                type="date"
                required
                value={taskForm.dueDate}
                onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Priority</label>
              <select
                value={taskForm.priority}
                onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                className="input-field"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Initial Status</label>
              <select
                value={taskForm.status}
                onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value })}
                className="input-field"
              >
                {KANBAN_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Create Task
            </button>
          </div>
        </form>
      </Modal>

      {/* Task Detail Modal */}
      <Modal
        isOpen={Boolean(activeTask)}
        onClose={() => setActiveTask(null)}
        title={activeTask ? `${activeTask.taskId} — ${activeTask.title}` : ''}
      >
        {activeTask && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-indigo-500">{activeTask.projectId?.name}</span>
                <span>•</span>
                <span className="flex items-center gap-1 text-slate-500">
                  <Calendar className="w-3.5 h-3.5" />
                  Due {formatDate(activeTask.dueDate)}
                </span>
              </div>
              {hasRole('Admin') && (
                <button
                  type="button"
                  onClick={() => handleDeleteTask(activeTask._id)}
                  className="text-xs text-rose-500 hover:underline flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Task
                </button>
              )}
            </div>

            {activeTask.description && (
              <p className="text-sm text-slate-600 dark:text-slate-300">{activeTask.description}</p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-slate-800">
              <div>
                <label className="block text-xs font-medium mb-1">Status</label>
                <select
                  value={activeTask.status}
                  disabled={!canModifyTask(activeTask)}
                  onChange={(e) => handleStatusChange(activeTask._id, e.target.value)}
                  className="input-field"
                >
                  {KANBAN_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Completion Progress ({activeTask.progress || 0}%)
                </label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  disabled={!canModifyTask(activeTask)}
                  value={activeTask.progress || 0}
                  onChange={(e) => handleProgressUpdate(activeTask._id, e.target.value)}
                  className="w-full accent-indigo-600 mt-2"
                />
              </div>
            </div>

            {/* Attachments */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5" />
                  Attachments ({activeTask.attachments?.length || 0})
                </h4>
                {canModifyTask(activeTask) && (
                  <label className="text-xs text-indigo-500 hover:underline cursor-pointer">
                    + Attach File
                    <input type="file" onChange={handleAttachmentUpload} className="hidden" />
                  </label>
                )}
              </div>
              <div className="space-y-1.5">
                {(activeTask.attachments || []).map((att) => (
                  <a
                    key={att._id}
                    href={buildAuthorizedDownloadUrl(`/tasks/${activeTask._id}/attachments/${att._id}/download`)}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-slate-800 text-xs hover:border-indigo-500/40"
                  >
                    <span>{att.originalName}</span>
                    <Download className="w-3.5 h-3.5 text-indigo-500" />
                  </a>
                ))}
              </div>
            </div>

            {/* Comments */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" />
                Comments ({activeTask.comments?.length || 0})
              </h4>
              {hasRole('Admin', 'Developer') && (
                <form onSubmit={handleAddComment} className="flex gap-2">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Write a comment..."
                    className="input-field flex-1"
                  />
                  <button type="submit" className="btn-primary text-xs">
                    Post
                  </button>
                </form>
              )}
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {(activeTask.comments || []).map((c) => (
                  <div key={c._id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-slate-800 text-xs">
                    <div className="flex justify-between mb-1">
                      <span className="font-semibold">{c.userName}</span>
                      <span className="text-[10px] text-slate-400">{formatDateTime(c.createdAt)}</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{c.text}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
