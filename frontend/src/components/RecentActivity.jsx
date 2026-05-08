import React, { useState, useEffect } from 'react'
import { ArrowLeft, Clock, Search, Calendar, X } from 'lucide-react'

export function RecentActivity({ onBack, token, showToast }) {
  const [activities, setActivities] = useState([])
  const [filteredActivities, setFilteredActivities] = useState([])
  const [loading, setLoading] = useState(true)
  const [nameFilter, setNameFilter] = useState('')
  const [startDateFilter, setStartDateFilter] = useState('')
  const [endDateFilter, setEndDateFilter] = useState('')

  useEffect(() => {
    const fetchActivities = async () => {
      try {
        setLoading(true)
        const params = new URLSearchParams()
        if (token) params.set('token', token)
        if (startDateFilter) params.set('startDate', startDateFilter)
        if (endDateFilter) params.set('endDate', endDateFilter)
        const query = params.toString() ? `?${params.toString()}` : ''
        
        const response = await fetch(`/api/recent-activities${query}`)
        if (!response.ok) {
          throw new Error('Failed to fetch activities')
        }
        
        const data = await response.json()
        setActivities(data.activities || [])
        setFilteredActivities(data.activities || [])
      } catch (error) {
        console.error('Failed to fetch activities:', error)
        showToast('error', 'Failed to Load', 'Failed to load recent activities.')
      } finally {
        setLoading(false)
      }
    }

    fetchActivities()
  }, [token, showToast, startDateFilter, endDateFilter])

  // Filter activities based on name (date filtering is done server-side)
  useEffect(() => {
    let filtered = [...activities]

    // Filter by name only (date filtering is handled server-side)
    if (nameFilter.trim()) {
      filtered = filtered.filter(activity => 
        activity.user_name.toLowerCase().includes(nameFilter.toLowerCase())
      )
    }

    setFilteredActivities(filtered)
  }, [activities, nameFilter])

  const clearFilters = () => {
    setNameFilter('')
    setStartDateFilter('')
    setEndDateFilter('')
  }

  const hasActiveFilters = nameFilter || startDateFilter || endDateFilter

  const formatDate = (dateString) => {
    if (!dateString) return 'Today'
    
    const date = new Date(dateString)
    const now = new Date()
    const diffTime = Math.abs(now - date)
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24))
    
    if (diffDays === 0) return 'Today'
    if (diffDays === 1) return 'Yesterday'
    if (diffDays < 7) return `${diffDays} days ago`
    
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }

  const formatActivityType = (type) => {
    const typeMap = {
      'task_created': 'Task Created',
      'task_updated': 'Task Updated',
      'priority_changed': 'Update Priority',
      'task_assigned': 'Task Assigned',
      'task_completed': 'Task Completed',
      'approval_pending': 'Pending Approval',
      'task_delegated': 'Task Delegated',
      'project_changed': 'Project Changed',
      'status_changed': 'Status Changed'
    }
    return typeMap[type] || type.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button
                onClick={onBack}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              >
                <ArrowLeft size={24} className="text-gray-700" />
              </button>
              <div>
                <h1 className="text-2xl font-bold text-gray-900">Recent Activity</h1>
                <p className="text-sm text-gray-500 mt-1">View all recent user activities</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Filters */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 mb-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Name Filter */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={20} />
              <input
                type="text"
                placeholder="Filter by name..."
                value={nameFilter}
                onChange={(e) => setNameFilter(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            {/* Start Date Filter */}
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={20} />
              <input
                type="date"
                placeholder="Start date"
                value={startDateFilter}
                onChange={(e) => setStartDateFilter(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                title="Filter activities from this date onwards"
              />
              <label className="absolute -top-2 left-2 bg-white px-1 text-xs text-gray-500">From</label>
            </div>

            {/* End Date Filter */}
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={20} />
              <input
                type="date"
                placeholder="End date"
                value={endDateFilter}
                onChange={(e) => setEndDateFilter(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                title="Filter activities up to this date"
              />
              <label className="absolute -top-2 left-2 bg-white px-1 text-xs text-gray-500">To</label>
            </div>

            {/* Clear Filters */}
            {hasActiveFilters && (
              <button
                onClick={clearFilters}
                className="flex items-center justify-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg transition-colors"
              >
                <X size={18} />
                Clear Filters
              </button>
            )}
          </div>

          {/* Results count and help text */}
          <div className="mt-3 text-sm text-gray-600">
            {hasActiveFilters ? (
              <div>
                Showing {filteredActivities.length} of {activities.length} activities
              </div>
            ) : (
              <div>
                Select a date range to filter activities. You can use either start date, end date, or both.
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8 text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
            <p className="text-gray-500 mt-4">Loading activities...</p>
          </div>
        ) : activities.length === 0 ? (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8 text-center">
            <Clock size={48} className="text-gray-400 mx-auto mb-4" />
            <p className="text-gray-500">No activities found</p>
          </div>
        ) : filteredActivities.length === 0 ? (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8 text-center">
            <Search size={48} className="text-gray-400 mx-auto mb-4" />
            <p className="text-gray-500">No activities match your filters</p>
            {hasActiveFilters && (
              <button
                onClick={clearFilters}
                className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-blue-600">
                  <tr>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-white uppercase tracking-wider">
                      Person Name
                    </th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-white uppercase tracking-wider">
                      Activity
                    </th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-white uppercase tracking-wider">
                      Date
                    </th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-white uppercase tracking-wider">
                      Value
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {filteredActivities.map((activity, index) => (
                    <tr key={activity.id} className={index % 2 === 0 ? 'bg-gray-50' : 'bg-white'}>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                        {activity.user_name}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
                        {formatActivityType(activity.activity_type)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
                        {formatDate(activity.created_at)}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-700">
                        {activity.activity_description || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
