import React, { useState, useEffect } from 'react'
import { Users, ArrowLeft, Shield, UserCheck, UserX, Search, Mail, UserCog, Trash2 } from 'lucide-react'
import { CompletedTasksDashboard } from './CompletedTasksDashboard'

export function UserManagement({ onBack, token, showToast, currentUserRole }) {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedRole, setSelectedRole] = useState('all')
  const [showDashboard, setShowDashboard] = useState(false)
  
  // Check if current user is admin (can change all roles) or manager (limited roles)
  const isAdmin = currentUserRole === 0
  const isManager = currentUserRole === 1
  const canChangeRoles = isAdmin || isManager

  useEffect(() => {
    loadUsers()
  }, [])

  const loadUsers = async () => {
    try {
      setLoading(true)
      const res = await fetch(`/api/users?token=${token}`)
      const data = await res.json()
      setUsers(data.users || [])
    } catch (error) {
      showToast('error', 'Load Failed', 'Failed to load users')
    } finally {
      setLoading(false)
    }
  }

  const handleRoleChange = async (userId, newRole) => {
    try {
      const res = await fetch(`/api/users/${userId}/role`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: newRole, token })
      })

      if (!res.ok) throw new Error('Failed to update role')

      showToast('success', 'Role Updated', 'User role has been updated successfully')
      loadUsers()
    } catch (error) {
      showToast('error', 'Update Failed', error.message || 'Failed to update user role')
    }
  }


  const handleDeleteUser = async (user) => {
    const confirmMessage = `Are you sure you want to delete "${user.first_name} ${user.last_name}"?\n\nThis will deactivate their account and they will lose access to the system.`;
    
    if (!window.confirm(confirmMessage)) {
      return
    }

    try {
      const res = await fetch(`/api/users/${user.id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'inactive', token })
      })

      if (!res.ok) throw new Error('Failed to delete user')

      showToast('success', 'User Deleted', `${user.first_name} ${user.last_name} has been deactivated`)
      loadUsers()
    } catch (error) {
      showToast('error', 'Delete Failed', error.message || 'Failed to delete user')
    }
  }

  const handleReactivateUser = async (user) => {
    const confirmMessage = `Are you sure you want to reactivate "${user.first_name} ${user.last_name}"?\n\nThis will restore their access to the system.`;
    
    if (!window.confirm(confirmMessage)) {
      return
    }

    try {
      const res = await fetch(`/api/users/${user.id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'active', token })
      })

      if (!res.ok) throw new Error('Failed to reactivate user')

      showToast('success', 'User Reactivated', `${user.first_name} ${user.last_name} has been reactivated`)
      loadUsers()
    } catch (error) {
      showToast('error', 'Reactivation Failed', error.message || 'Failed to reactivate user')
    }
  }

  const getRoleBadge = (role) => {
    const roleConfig = {
      0: { label: 'Admin', class: 'bg-purple-100 text-purple-800', icon: <Shield size={12} /> },
      1: { label: 'Manager', class: 'bg-blue-100 text-blue-800', icon: <UserCog size={12} /> },
      2: { label: 'Team Lead', class: 'bg-green-100 text-green-800', icon: <UserCheck size={12} /> },
      3: { label: 'Employee', class: 'bg-gray-100 text-gray-800', icon: <Users size={12} /> }
    }
    const config = roleConfig[role] || roleConfig[3]
    return (
      <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${config.class}`}>
        {config.icon}
        {config.label}
      </span>
    )
  }

  const getStatusBadge = (status) => {
    return status === 'active' ? (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800">
        <UserCheck size={12} />
        Active
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-red-100 text-red-800">
        <UserX size={12} />
        Inactive
      </span>
    )
  }

  const filteredUsers = users.filter(user => {
    const matchesSearch = 
      user.first_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.last_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.username?.toLowerCase().includes(searchTerm.toLowerCase())
    
    const matchesRole = selectedRole === 'all' || user.role === parseInt(selectedRole)
    
    return matchesSearch && matchesRole
  })

  // Show dashboard if requested
  if (showDashboard) {
    return (
      <CompletedTasksDashboard
        onBack={() => setShowDashboard(false)}
        token={token}
        showToast={showToast}
        team={users}
      />
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center gap-4">
          <button
            onClick={onBack}
            className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <ArrowLeft size={20} />
          </button>
          <div className="flex items-center gap-3">
            <Users size={24} className="text-blue-600" />
            <h1 className="text-2xl font-bold text-gray-900">User Management</h1>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="flex-1 relative">
            <Search size={18} className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search users by name or username..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>
          <select
            value={selectedRole}
            onChange={(e) => setSelectedRole(e.target.value)}
            className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          >
            <option value="all">All Roles</option>
            <option value="0">Admin</option>
            <option value="1">Manager</option>
            <option value="2">Team Lead</option>
            <option value="3">Employee</option>
          </select>
        </div>
      </div>

      {/* Content */}
      <div className="p-6">
        {loading ? (
          <div className="text-center py-12">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
            <p className="mt-2 text-gray-600">Loading users...</p>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="text-center py-16">
            <Users size={48} className="mx-auto text-gray-300 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No users found</h3>
            <p className="text-gray-500">
              {searchTerm || selectedRole !== 'all' ? 'Try adjusting your filters' : 'No users available'}
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-lg shadow overflow-hidden">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    User
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Username
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Role
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Actions
                    {!canChangeRoles && <span className="text-xs text-gray-400 ml-1">(Role only)</span>}
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredUsers.map(user => (
                  <tr key={user.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <div className="h-10 w-10 flex-shrink-0">
                          <div className="h-10 w-10 rounded-full bg-blue-500 flex items-center justify-center text-white font-semibold">
                            {user.first_name?.charAt(0) || 'U'}
                          </div>
                        </div>
                        <div className="ml-4">
                          <div className="text-sm font-medium text-gray-900">
                            {user.first_name} {user.last_name}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm text-gray-900">@{user.username || 'N/A'}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {getRoleBadge(user.role)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {getStatusBadge(user.status)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm">
                      <div className="flex gap-2">
                        {canChangeRoles && !(user.username === 'no_person' && !isAdmin) && user.status === 'active' && (
                          <select
                            value={user.role}
                            onChange={(e) => handleRoleChange(user.id, parseInt(e.target.value))}
                            className="px-3 py-1 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                          >
                            {currentUserRole === 0 && <option value="0">Admin</option>}
                            <option value="1">Manager</option>
                            <option value="2">Team Lead</option>
                            <option value="3">Employee</option>
                          </select>
                        )}
                        {canChangeRoles && user.username !== 'no_person' && (
                          <>
                            {user.status === 'active' ? (
                              <button
                                onClick={() => handleDeleteUser(user)}
                                className="px-2 py-1 bg-red-100 text-red-700 hover:bg-red-200 rounded-lg text-sm transition-colors flex items-center gap-1"
                                title="Delete user (deactivate account)"
                              >
                                <Trash2 size={12} />
                              </button>
                            ) : (
                              <button
                                onClick={() => handleReactivateUser(user)}
                                className="px-2 py-1 bg-green-100 text-green-700 hover:bg-green-200 rounded-lg text-sm transition-colors flex items-center gap-1"
                                title="Reactivate user account"
                              >
                                <UserCheck size={12} />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

