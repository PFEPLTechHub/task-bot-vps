import React, { useState } from 'react'
import { ArrowLeft, Book, Video, CheckCircle, Info, Users, ClipboardList, Settings, Upload, FileText, BarChart3, Calendar, Search, Filter } from 'lucide-react'
import bulkUploadVideo from '../videos/bulkupload.mp4'
import approveTaskVideo from '../videos/approvetask.mp4'
import completingTaskVideo from '../videos/completingtask.mp4'

const ROLE_SECTIONS = [
  { id: 'admin', name: 'Administrator', icon: Settings, color: 'bg-purple-500' },
  { id: 'manager', name: 'Manager', icon: Users, color: 'bg-blue-500' },
  { id: 'employee', name: 'Employee', icon: ClipboardList, color: 'bg-green-500' }
]

export function UserGuide({ onBack, currentUserRole }) {
  const [activeSection, setActiveSection] = useState(null)
  const [searchTerm, setSearchTerm] = useState('')

  // Filter sections based on user role
  const getVisibleSections = () => {
    if (currentUserRole === 0) {
      // Admin sees all sections
      return ROLE_SECTIONS
    } else if (currentUserRole === 1) {
      // Manager sees only Manager section
      return ROLE_SECTIONS.filter(s => s.id === 'manager')
    } else if (currentUserRole === 3) {
      // Employee sees only Employee section
      return ROLE_SECTIONS.filter(s => s.id === 'employee')
    }
    return []
  }

  const visibleSections = getVisibleSections()

  // Determine which role section to show first based on user's role
  const getInitialSection = () => {
    if (currentUserRole === 0) return 'admin'
    if (currentUserRole === 1) return 'manager'
    if (currentUserRole === 3) return 'employee'
    return null
  }

  React.useEffect(() => {
    const initial = getInitialSection()
    if (initial) {
      setActiveSection(initial)
    }
  }, [currentUserRole])

  const scrollToSection = (sectionId) => {
    setActiveSection(sectionId)
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // Video placeholder component
  const VideoPlaceholder = ({ title, description, feature }) => (
    <div className="my-6 p-6 bg-gray-50 rounded-lg border-2 border-dashed border-blue-300">
      <div className="flex items-start gap-4">
        <div className="flex-shrink-0">
          <Video className="w-8 h-8 text-blue-500" />
        </div>
        <div className="flex-1">
          <h4 className="font-semibold text-gray-900 mb-1">{title}</h4>
          <p className="text-sm text-gray-600 mb-3">{description}</p>
          <div className="bg-blue-100 p-4 rounded-lg text-center">
            <p className="text-sm text-blue-800 font-medium mb-2">📹 Video Demo Coming Soon</p>
            <p className="text-xs text-blue-600">
              Video will show step-by-step instructions for: <strong>{feature}</strong>
            </p>
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button
                onClick={onBack}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
                title="Go back"
              >
                <ArrowLeft className="w-5 h-5 text-gray-600" />
              </button>
              <div className="flex items-center gap-3">
                <Book className="w-6 h-6 text-blue-600" />
                <h1 className="text-2xl font-bold text-gray-900">User Guide</h1>
              </div>
            </div>
            <div className="text-sm text-gray-500">
              Your complete guide to using the Task Management System
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-8">
        <div className="flex gap-8">
          {/* Sidebar Navigation */}
          <div className="w-64 flex-shrink-0">
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sticky top-24">
              <div className="mb-4">
                <input
                  type="text"
                  placeholder="Search guide..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <nav className="space-y-2">
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                  Quick Navigation
                </div>
                {visibleSections.map((section) => {
                  const Icon = section.icon
                  return (
                    <button
                      key={section.id}
                      onClick={() => scrollToSection(section.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                        activeSection === section.id
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {section.name}
                    </button>
                  )
                })}
              </nav>

              {/* Quick Links - Filtered by role */}
              <div className="mt-6 pt-6 border-t border-gray-200">
                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                  Common Tasks
                </div>
                <div className="space-y-1 text-sm">
                  {/* Bulk Upload Tasks - Manager and Admin */}
                  {(currentUserRole === 0 || currentUserRole === 1) && (
                    <button onClick={() => scrollToSection('manager')} className="block w-full text-left px-3 py-1 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded">
                      Bulk Upload Tasks
                    </button>
                  )}
                  {/* Bulk Invite Users - Admin only */}
                  {currentUserRole === 0 && (
                    <button onClick={() => scrollToSection('admin')} className="block w-full text-left px-3 py-1 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded">
                      Bulk Invite Users
                    </button>
                  )}
                  {/* Create Task - Manager and Admin */}
                  {(currentUserRole === 0 || currentUserRole === 1) && (
                    <button onClick={() => scrollToSection('manager')} className="block w-full text-left px-3 py-1 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded">
                      Create Task
                    </button>
                  )}
                  {/* Complete Task - Employee and Admin */}
                  {(currentUserRole === 0 || currentUserRole === 3) && (
                    <button onClick={() => scrollToSection('employee')} className="block w-full text-left px-3 py-1 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded">
                      Complete Task
                    </button>
                  )}
                  {/* Approve Task - Manager and Admin */}
                  {(currentUserRole === 0 || currentUserRole === 1) && (
                    <button onClick={() => scrollToSection('manager')} className="block w-full text-left px-3 py-1 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded">
                      Approve Task
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Main Content */}
          <div className="flex-1">
            {/* Getting Started */}
            <section className="bg-white rounded-lg shadow-sm border border-gray-200 p-8 mb-8">
              <h2 className="text-3xl font-bold text-gray-900 mb-4">Getting Started</h2>
              <p className="text-lg text-gray-600 mb-6">
                Welcome to the Task Management System! This guide will help you understand how to use all the features available to your role.
              </p>
              
              <div className="grid md:grid-cols-2 gap-4 mb-6">
                <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                  <h3 className="font-semibold text-blue-900 mb-2">🎯 Your Role</h3>
                  <p className="text-sm text-blue-700">
                    The system has different features based on your role. Make sure you're viewing the section that matches your role for the most relevant information.
                  </p>
                </div>
                <div className="p-4 bg-green-50 rounded-lg border border-green-200">
                  <h3 className="font-semibold text-green-900 mb-2">💡 Quick Tips</h3>
                  <p className="text-sm text-green-700">
                    Use the search bar at the top to find specific tasks. Use filters to narrow down your view. Click on any task to see more details.
                  </p>
                </div>
              </div>

              <VideoPlaceholder
                title="System Overview"
                description="Get a quick tour of the main interface and learn where everything is located."
                feature="System Overview and Navigation"
              />
            </section>

            {/* Administrator Guide - Only visible to Admins */}
            {currentUserRole === 0 && (
            <section id="admin" className="bg-white rounded-lg shadow-sm border border-gray-200 p-8 mb-8">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 bg-purple-500 rounded-lg flex items-center justify-center">
                  <Settings className="w-6 h-6 text-white" />
                </div>
                <h2 className="text-3xl font-bold text-gray-900">Administrator Guide</h2>
              </div>

              <p className="text-lg text-gray-600 mb-6">
                As an Administrator, you have full control over the system. You can manage users, projects, tasks, and system settings.
              </p>

              <div className="space-y-8">
                {/* Managing Users */}
                <div id="manage-users">
                  <h3 className="text-2xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Users className="w-6 h-6 text-purple-600" />
                    Managing Users
                  </h3>
                  
                  <div className="bg-gray-50 rounded-lg p-6 mb-4">
                    <h4 className="font-semibold text-gray-900 mb-3">How to Add Users:</h4>
                    <ol className="list-decimal list-inside space-y-2 text-gray-700">
                      <li>Click on your profile avatar in the top-left corner</li>
                      <li>Select "User Management" from the menu</li>
                      <li>Click the "Add User" button</li>
                      <li>Fill in the user's information (name, email, role, etc.)</li>
                      <li>Click "Save" to create the user</li>
                      <li>The user will receive an invitation email automatically</li>
                    </ol>
                  </div>

                  <VideoPlaceholder
                    title="Adding and Managing Users"
                    description="Learn how to add new users, change their roles, and manage user accounts."
                    feature="User Management"
                  />
                </div>

                {/* Bulk Invite */}
                <div id="bulk-invite">
                  <h3 className="text-2xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Upload className="w-6 h-6 text-purple-600" />
                    Bulk Invite Users
                  </h3>
                  
                  <div className="bg-gray-50 rounded-lg p-6 mb-4">
                    <p className="text-gray-700 mb-4">
                      Instead of adding users one by one, you can invite multiple users at once using an Excel file. This saves a lot of time!
                    </p>
                    
                    <h4 className="font-semibold text-gray-900 mb-3">Step-by-Step:</h4>
                    <ol className="list-decimal list-inside space-y-2 text-gray-700 mb-4">
                      <li>Click on your profile avatar and select "Admin"</li>
                      <li>Click the "Bulk Upload" button (green button)</li>
                      <li>Select a Manager from the dropdown (all new users will be assigned to this manager)</li>
                      <li>Click "Next"</li>
                      <li>Upload your Excel file (.xlsx or .xls format)</li>
                      <li>Review the data - check for any errors (highlighted in red)</li>
                      <li>Click "Send Invites" to send invitation emails to all valid users</li>
                    </ol>

                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
                      <h5 className="font-semibold text-blue-900 mb-2">📋 Excel File Format:</h5>
                      <p className="text-sm text-blue-700 mb-2">Your Excel file needs these columns:</p>
                      <ul className="list-disc list-inside text-sm text-blue-700 space-y-1">
                        <li><strong>first name</strong> (required) - User's first name</li>
                        <li><strong>last name</strong> (optional) - User's last name</li>
                        <li><strong>email</strong> (required) - User's email address</li>
                        <li><strong>phone</strong> (optional) - Phone number (10 digits)</li>
                        <li><strong>id</strong> (optional) - Username for web login</li>
                        <li><strong>password</strong> (optional) - Password for web login</li>
                      </ul>
                    </div>
                  </div>

                  <VideoPlaceholder
                    title="Bulk Invite Users"
                    description="Watch a step-by-step video showing how to prepare your Excel file and invite multiple users at once."
                    feature="Bulk User Invitation"
                  />
                </div>

                {/* Managing Projects */}
                <div>
                  <h3 className="text-2xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <FileText className="w-6 h-6 text-purple-600" />
                    Managing Projects
                  </h3>
                  
                  <div className="bg-gray-50 rounded-lg p-6 mb-4">
                    <h4 className="font-semibold text-gray-900 mb-3">Creating a Project:</h4>
                    <ol className="list-decimal list-inside space-y-2 text-gray-700">
                      <li>Click on your profile avatar</li>
                      <li>Select "Projects" from the menu</li>
                      <li>Click "Create New Project"</li>
                      <li>Enter the project name and description</li>
                      <li>Set start and end dates (optional)</li>
                      <li>Click "Save" to create the project</li>
                    </ol>
                  </div>
                </div>

                {/* System Settings */}
                <div>
                  <h3 className="text-2xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Settings className="w-6 h-6 text-purple-600" />
                    System Settings & Reports
                  </h3>
                  
                  <div className="bg-gray-50 rounded-lg p-6 mb-4">
                    <p className="text-gray-700 mb-4">
                      As an administrator, you have access to detailed reports and can change system-wide settings.
                    </p>
                    <ul className="list-disc list-inside space-y-2 text-gray-700">
                      <li>View comprehensive task reports and analytics</li>
                      <li>Access the admin dashboard for system overview</li>
                      <li>Change user roles and permissions</li>
                      <li>View all tasks across all teams and projects</li>
                      <li>Manage system maintenance mode</li>
                    </ul>
                  </div>
                </div>
              </div>
            </section>
            )}

            {/* Manager Guide - Visible to Managers and Admins */}
            {(currentUserRole === 0 || currentUserRole === 1) && (
            <section id="manager" className="bg-white rounded-lg shadow-sm border border-gray-200 p-8 mb-8">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 bg-blue-500 rounded-lg flex items-center justify-center">
                  <Users className="w-6 h-6 text-white" />
                </div>
                <h2 className="text-3xl font-bold text-gray-900">Manager Guide</h2>
              </div>

              <p className="text-lg text-gray-600 mb-6">
                As a Manager, you can create tasks in bulk, assign them to your team members, approve completed work, and track progress.
              </p>

              <div className="space-y-8">
                {/* Bulk Task Creation */}
                <div id="bulk-upload">
                  <h3 className="text-2xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Upload className="w-6 h-6 text-blue-600" />
                    Bulk Task Creation
                  </h3>
                  
                  <div className="bg-gray-50 rounded-lg p-6 mb-4">
                    <p className="text-gray-700 mb-4">
                      Need to create multiple tasks at once? Use the Bulk Task Creation feature! This is perfect when you have many tasks to assign.
                    </p>
                    
                    <h4 className="font-semibold text-gray-900 mb-3">Step-by-Step:</h4>
                    <ol className="list-decimal list-inside space-y-2 text-gray-700 mb-4">
                      <li>Click the green "Bulk Upload" button in the header (or click your avatar → Bulk Create)</li>
                      <li>Select a project from the dropdown</li>
                      <li>You'll see a table with task rows</li>
                      <li>Fill in each row:
                        <ul className="list-disc list-inside ml-6 mt-2 space-y-1">
                          <li><strong>Description</strong> - What needs to be done</li>
                          <li><strong>Employee</strong> - Who will do the task</li>
                          <li><strong>Due Date</strong> - When it's due</li>
                          <li><strong>Priority</strong> - High, Medium, or Low</li>
                        </ul>
                      </li>
                      <li>Click "Add Row" to add more tasks if needed</li>
                      <li>To add images to tasks:
                        <ul className="list-disc list-inside ml-6 mt-2 space-y-1">
                          <li><strong>Click Upload:</strong> Click the "Add" button in the Actions column</li>
                          <li><strong>Drag & Drop:</strong> Drag an image file directly onto a task row</li>
                          <li><strong>Paste:</strong> Take a screenshot (Win+Shift+S) and paste it (Ctrl+V) while focused on a row</li>
                        </ul>
                      </li>
                      <li>Click "Create All Tasks" when you're done</li>
                    </ol>

                    <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-4">
                      <h5 className="font-semibold text-yellow-900 mb-2">💡 Pro Tips:</h5>
                      <ul className="list-disc list-inside text-sm text-yellow-700 space-y-1">
                        <li>Click on any description field to "focus" a row - pasted images will go to the focused row</li>
                        <li>You can drag images directly from your computer onto specific rows</li>
                        <li>Supported image formats: JPG, PNG, GIF, WebP (max 10MB per image)</li>
                        <li>Each task can have multiple images</li>
                      </ul>
                    </div>
                  </div>

                {/* Bulk Task Creation - Video Demo */}
                <div className="my-6">
                  <h4 className="font-semibold text-gray-900 mb-2">Bulk Task Creation - Video Demo</h4>
                  <p className="text-sm text-gray-600 mb-3">
                    Watch this video to see how to create many tasks at once, including how to use drag-and-drop and paste for images.
                  </p>
                  <div className="bg-black rounded-lg overflow-hidden shadow-lg">
                    <video
                      controls
                      src={bulkUploadVideo}
                      className="w-full max-h-[480px]"
                    >
                      Your browser does not support the video tag.
                    </video>
                  </div>
                </div>
                </div>

                {/* Approving Tasks */}
                <div id="approve-task">
                  <h3 className="text-2xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <CheckCircle className="w-6 h-6 text-blue-600" />
                    Approving Completed Tasks
                  </h3>
                  
                  <div className="bg-gray-50 rounded-lg p-6 mb-4">
                    <h4 className="font-semibold text-gray-900 mb-3">How to Approve:</h4>
                    <ol className="list-decimal list-inside space-y-2 text-gray-700">
                      <li>When an employee completes a task, you'll see a notification</li>
                      <li>Click on the task card to view details</li>
                      <li>Review the completion notes and any images submitted</li>
                      <li>Click "Approve" if the work is satisfactory</li>
                      <li>Or click "Reject" if changes are needed (add a reason)</li>
                    </ol>
                  </div>

                  {/* Approving Tasks - Video Demo */}
                  <div className="my-6">
                    <h4 className="font-semibold text-gray-900 mb-2">Approving Tasks - Video Demo</h4>
                    <p className="text-sm text-gray-600 mb-3">
                      Watch this video to see how to review completed tasks and approve or reject them with feedback.
                    </p>
                    <div className="bg-black rounded-lg overflow-hidden shadow-lg">
                      <video
                        controls
                        src={approveTaskVideo}
                        className="w-full max-h-[480px]"
                      >
                        Your browser does not support the video tag.
                      </video>
                    </div>
                  </div>
                </div>

                {/* Viewing and Filtering */}
                <div>
                  <h3 className="text-2xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Filter className="w-6 h-6 text-blue-600" />
                    Viewing and Filtering Tasks
                  </h3>
                  
                  <div className="bg-gray-50 rounded-lg p-6 mb-4">
                    <h4 className="font-semibold text-gray-900 mb-3">Different Views:</h4>
                    <ul className="list-disc list-inside space-y-2 text-gray-700 mb-4">
                      <li><strong>Employee View:</strong> See all tasks grouped by employee</li>
                      <li><strong>Status View:</strong> See tasks grouped by their status (Pending, In Progress, Completed, etc.)</li>
                      <li><strong>Project View:</strong> See all tasks organized by project</li>
                      <li><strong>Priority View:</strong> See tasks organized by priority level</li>
                      <li><strong>CC View:</strong> See tasks you're copied on</li>
                    </ul>

                    <h4 className="font-semibold text-gray-900 mb-3 mt-4">Using Filters:</h4>
                    <ul className="list-disc list-inside space-y-2 text-gray-700">
                      <li>Use the <strong>Status</strong> dropdown to filter by task status</li>
                      <li>Use the <strong>Filter</strong> icon to show/hide Member tasks and Global tasks</li>
                      <li>Use the <strong>Search</strong> bar to find specific tasks by keyword</li>
                    </ul>
                  </div>
                </div>
              </div>
            </section>
            )}

            {/* Employee Guide - Visible to Employees and Admins */}
            {(currentUserRole === 0 || currentUserRole === 3) && (
            <section id="employee" className="bg-white rounded-lg shadow-sm border border-gray-200 p-8 mb-8">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 bg-green-500 rounded-lg flex items-center justify-center">
                  <ClipboardList className="w-6 h-6 text-white" />
                </div>
                <h2 className="text-3xl font-bold text-gray-900">Employee Guide</h2>
              </div>

              <p className="text-lg text-gray-600 mb-6">
                As an Employee, you can view your assigned tasks, mark them as complete, and submit them for approval.
              </p>

              <div className="space-y-8">
                {/* Viewing Tasks */}
                <div>
                  <h3 className="text-2xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Search className="w-6 h-6 text-green-600" />
                    Viewing Your Tasks
                  </h3>
                  
                  <div className="bg-gray-50 rounded-lg p-6 mb-4">
                    <p className="text-gray-700 mb-4">
                      When you log in, you'll see all tasks assigned to you. Tasks are organized by their status.
                    </p>
                    <ul className="list-disc list-inside space-y-2 text-gray-700">
                      <li><strong>Pending:</strong> Tasks that haven't been started yet</li>
                      <li><strong>In Progress:</strong> Tasks you're currently working on</li>
                      <li><strong>Completed:</strong> Tasks you've finished (waiting for approval)</li>
                      <li><strong>Overdue:</strong> Tasks that are past their due date</li>
                    </ul>
                  </div>
                </div>

                {/* Completing Tasks */}
                <div id="complete-task">
                  <h3 className="text-2xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <CheckCircle className="w-6 h-6 text-green-600" />
                    Completing Tasks
                  </h3>
                  
                  <div className="bg-gray-50 rounded-lg p-6 mb-4">
                    <h4 className="font-semibold text-gray-900 mb-3">Step-by-Step:</h4>
                    <ol className="list-decimal list-inside space-y-2 text-gray-700">
                      <li>Click on a task card to open the task details</li>
                      <li>Review the task description and requirements</li>
                      <li>Complete the work as described</li>
                      <li>Click "Complete Task" button</li>
                      <li>Add completion notes explaining what was done</li>
                      <li>Upload any images or files that show your work (optional but helpful)</li>
                      <li>Click "Submit for Approval"</li>
                      <li>Your manager will review and approve or request changes</li>
                    </ol>

                    <div className="bg-green-50 border border-green-200 rounded-lg p-4 mt-4">
                      <h5 className="font-semibold text-green-900 mb-2">💡 Tips for Submitting:</h5>
                      <ul className="list-disc list-inside text-sm text-green-700 space-y-1">
                        <li>Add clear completion notes so your manager understands what was done</li>
                        <li>Include screenshots or photos of your work when possible</li>
                        <li>If the task requirements changed, mention it in your notes</li>
                        <li>Submit tasks before the due date to avoid overdue status</li>
                      </ul>
                    </div>
                  </div>

                  {/* Completing Tasks - Video Demo */}
                  <div className="my-6">
                    <h4 className="font-semibold text-gray-900 mb-2">Completing a Task - Video Demo</h4>
                    <p className="text-sm text-gray-600 mb-3">
                      Watch this video to see how to open a task, add completion notes, upload images, and submit it for approval.
                    </p>
                    <div className="bg-black rounded-lg overflow-hidden shadow-lg">
                      <video
                        controls
                        src={completingTaskVideo}
                        className="w-full max-h-[480px]"
                      >
                        Your browser does not support the video tag.
                      </video>
                    </div>
                  </div>
                </div>

                {/* Task Status */}
                <div>
                  <h3 className="text-2xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Info className="w-6 h-6 text-green-600" />
                    Understanding Task Status
                  </h3>
                  
                  <div className="bg-gray-50 rounded-lg p-6 mb-4">
                    <div className="space-y-4">
                      <div className="border-l-4 border-yellow-400 pl-4">
                        <h4 className="font-semibold text-gray-900">⏳ Pending</h4>
                        <p className="text-sm text-gray-600">Task is assigned but not started yet</p>
                      </div>
                      <div className="border-l-4 border-blue-400 pl-4">
                        <h4 className="font-semibold text-gray-900">🔄 In Progress</h4>
                        <p className="text-sm text-gray-600">You're currently working on this task</p>
                      </div>
                      <div className="border-l-4 border-green-400 pl-4">
                        <h4 className="font-semibold text-gray-900">✅ Completed (Pending Approval)</h4>
                        <p className="text-sm text-gray-600">You've submitted the task, waiting for manager approval</p>
                      </div>
                      <div className="border-l-4 border-red-400 pl-4">
                        <h4 className="font-semibold text-gray-900">❌ Rejected</h4>
                        <p className="text-sm text-gray-600">Manager requested changes - check the feedback and resubmit</p>
                      </div>
                      <div className="border-l-4 border-purple-400 pl-4">
                        <h4 className="font-semibold text-gray-900">✔️ Approved</h4>
                        <p className="text-sm text-gray-600">Task is complete and approved by your manager</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Profile Management */}
                <div>
                  <h3 className="text-2xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Users className="w-6 h-6 text-green-600" />
                    Managing Your Profile
                  </h3>
                  
                  <div className="bg-gray-50 rounded-lg p-6 mb-4">
                    <h4 className="font-semibold text-gray-900 mb-3">Updating Your Profile:</h4>
                    <ol className="list-decimal list-inside space-y-2 text-gray-700">
                      <li>Click on your profile avatar in the top-left corner</li>
                      <li>Select "Profile" from the menu</li>
                      <li>Update your information:
                        <ul className="list-disc list-inside ml-6 mt-2 space-y-1">
                          <li>Change your profile picture</li>
                          <li>Update your web login username and password</li>
                          <li>View your task statistics</li>
                        </ul>
                      </li>
                      <li>Click "Save" to apply changes</li>
                    </ol>
                  </div>
                </div>
              </div>
            </section>
            )}

            {/* Common Features - Visible to all users */}
            <section className="bg-white rounded-lg shadow-sm border border-gray-200 p-8 mb-8">
              <h2 className="text-3xl font-bold text-gray-900 mb-6">Common Features for Everyone</h2>

              <div className="space-y-6">
                {/* Searching */}
                <div>
                  <h3 className="text-xl font-semibold text-gray-900 mb-3 flex items-center gap-2">
                    <Search className="w-5 h-5 text-gray-600" />
                    Searching for Tasks
                  </h3>
                  <div className="bg-gray-50 rounded-lg p-4">
                    <p className="text-gray-700">
                      Use the search bar at the top to quickly find tasks. You can search by task description, project name, or employee name.
                    </p>
                  </div>
                </div>

                {/* Calendar View */}
                <div>
                  <h3 className="text-xl font-semibold text-gray-900 mb-3 flex items-center gap-2">
                    <Calendar className="w-5 h-5 text-gray-600" />
                    Calendar View
                  </h3>
                  <div className="bg-gray-50 rounded-lg p-4">
                    <p className="text-gray-700">
                      Access the calendar view from your profile menu to see all your tasks organized by date. This helps you plan your week ahead.
                    </p>
                  </div>
                </div>

                {/* Reports */}
                <div>
                  <h3 className="text-xl font-semibold text-gray-900 mb-3 flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-gray-600" />
                    Viewing Reports
                  </h3>
                  <div className="bg-gray-50 rounded-lg p-4">
                    <p className="text-gray-700">
                      Click on the "Reports" tab to see detailed statistics about your tasks, completion rates, and productivity.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Troubleshooting */}
            <section className="bg-white rounded-lg shadow-sm border border-gray-200 p-8 mb-8">
              <h2 className="text-3xl font-bold text-gray-900 mb-6">Troubleshooting</h2>

              <div className="space-y-4">
                <div className="border-l-4 border-red-400 bg-red-50 p-4 rounded">
                  <h3 className="font-semibold text-red-900 mb-2">❓ I can't see my tasks</h3>
                  <p className="text-sm text-red-700">
                    Make sure you're logged in with the correct account. Try refreshing the page. If issues persist, contact your administrator.
                  </p>
                </div>

                <div className="border-l-4 border-yellow-400 bg-yellow-50 p-4 rounded">
                  <h3 className="font-semibold text-yellow-900 mb-2">❓ Images won't upload</h3>
                  <p className="text-sm text-yellow-700">
                    Check that your image is in a supported format (JPG, PNG, GIF, WebP) and is under 10MB. Try using a different browser if problems continue.
                  </p>
                </div>

                <div className="border-l-4 border-blue-400 bg-blue-50 p-4 rounded">
                  <h3 className="font-semibold text-blue-900 mb-2">❓ Can't find a feature</h3>
                  <p className="text-sm text-blue-700">
                    Some features are only available to certain roles. Make sure you're looking in the correct section of this guide for your role.
                  </p>
                </div>

                <div className="border-l-4 border-green-400 bg-green-50 p-4 rounded">
                  <h3 className="font-semibold text-green-900 mb-2">❓ Need more help?</h3>
                  <p className="text-sm text-green-700">
                    Contact your system administrator or manager for assistance. They can help with account issues, permissions, and other questions.
                  </p>
                </div>
              </div>
            </section>

            {/* Footer */}
            <div className="text-center py-8 text-gray-500 text-sm">
              <p>Last updated: {new Date().toLocaleDateString()}</p>
              <p className="mt-2">For technical support, contact your system administrator</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

