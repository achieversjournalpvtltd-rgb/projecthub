import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { SocketProvider } from './context/SocketContext';
import ProtectedRoute from './components/ProtectedRoute';
import DashboardLayout from './layouts/DashboardLayout';

import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ForcePasswordChangePage from './pages/ForcePasswordChangePage';
import DashboardPage from './pages/DashboardPage';
import ProjectsPage from './pages/ProjectsPage';
import CreateProjectPage from './pages/CreateProjectPage';
import ProjectDetailsPage from './pages/ProjectDetailsPage';
import TasksPage from './pages/TasksPage';
import ExpensesPage from './pages/ExpensesPage';
import QuotationsPage from './pages/QuotationsPage';
import CreateQuotationPage from './pages/CreateQuotationPage';
import CodeRepositoryPage from './pages/CodeRepositoryPage';
import TeamPage from './pages/TeamPage';
import SettingsPage from './pages/SettingsPage';
import SuperAdminCompaniesPage from './pages/SuperAdminCompaniesPage';
import AttendancePage from './pages/AttendancePage';
import PayrollPage from './pages/PayrollPage';
import ApprovalsPage from './pages/ApprovalsPage';
import CustomersPage from './pages/CustomersPage';
import RecycleBinPage from './pages/RecycleBinPage';
import ActivityPage from './pages/ActivityPage';
import WorkflowManagementPage from './pages/WorkflowManagementPage';
import SuperAdminProjectsPage from './pages/SuperAdminProjectsPage';
import AttendanceSettingsPage from './pages/AttendanceSettingsPage';

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SocketProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />

              <Route
                path="/change-password"
                element={
                  <ProtectedRoute allowPasswordChange>
                    <ForcePasswordChangePage />
                  </ProtectedRoute>
                }
              />

              <Route
                element={
                  <ProtectedRoute>
                    <DashboardLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/projects" element={<ProjectsPage />} />
                <Route
                  path="/projects/new"
                  element={
                    <ProtectedRoute allowedRoles={['Admin']}>
                      <CreateProjectPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/projects/:id" element={<ProjectDetailsPage />} />
                <Route path="/tasks" element={<TasksPage />} />
                <Route path="/expenses" element={<ExpensesPage />} />
                <Route path="/quotations" element={<QuotationsPage />} />
                <Route path="/quotations/new" element={<CreateQuotationPage />} />
                <Route path="/repository" element={<CodeRepositoryPage />} />
                <Route path="/repository/:projectId" element={<CodeRepositoryPage />} />
                <Route path="/team" element={<TeamPage />} />
                <Route path="/attendance" element={<AttendancePage />} />
                <Route
                  path="/attendance/settings"
                  element={
                    <ProtectedRoute allowedRoles={['Admin', 'Super Admin']}>
                      <AttendanceSettingsPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/workflow" element={<WorkflowManagementPage />} />
                <Route path="/payroll" element={<PayrollPage />} />
                <Route path="/approvals" element={<ApprovalsPage />} />
                <Route path="/customers" element={<CustomersPage />} />
                <Route path="/recycle-bin" element={<RecycleBinPage />} />
                <Route path="/activity" element={<ActivityPage />} />
                <Route
                  path="/super-admin/projects"
                  element={
                    <ProtectedRoute allowedRoles={['Super Admin']}>
                      <SuperAdminProjectsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/super-admin/companies"
                  element={
                    <ProtectedRoute allowedRoles={['Super Admin']}>
                      <SuperAdminCompaniesPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>

              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </BrowserRouter>
        </SocketProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
