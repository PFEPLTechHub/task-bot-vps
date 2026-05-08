import React, { useState, useEffect } from 'react'
import { ArrowLeft, Calendar, BarChart3, Users, CheckCircle } from 'lucide-react'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js'
import { Bar } from 'react-chartjs-2'

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend
)

export function CompletedTasksDashboard({ onBack, token, showToast, team }) {
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [dashboardData, setDashboardData] = useState(null)
  const [loading, setLoading] = useState(false)

  // Default date range: last 30 days
  useEffect(() => {
    const today = new Date()
    const thirtyDaysAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000)
    setEndDate(today.toISOString().split('T')[0])
    setStartDate(thirtyDaysAgo.toISOString().split('T')[0])
  }, [])

  const fetchDashboardData = async () => {
    if (!startDate || !endDate) {
      showToast('error', 'Date Range Required', 'Please select both start and end dates')
      return
    }
    if (new Date(startDate) > new Date(endDate)) {
      showToast('error', 'Invalid Date Range', 'Start date must be before end date')
      return
    }

    setLoading(true)
    try {
      const response = await fetch(
        `/api/dashboard/completed-tasks?start_date=${startDate}&end_date=${endDate}&token=${token}`
      )
      const data = await response.json()

      if (!response.ok) throw new Error(data.error || 'Failed to fetch dashboard data')

      console.log('✅ Dashboard data received:', data)
      setDashboardData(data)
    } catch (error) {
      console.error('Dashboard fetch error:', error)
      showToast('error', 'Fetch Failed', error.message || 'Failed to load dashboard data')
    } finally {
      setLoading(false)
    }
  }

  // Chart configuration
  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false
      },
      title: {
        display: false
      },
      tooltip: {
        backgroundColor: 'rgba(0, 0, 0, 0.8)',
        titleColor: 'white',
        bodyColor: 'white',
        borderColor: 'rgba(255, 255, 255, 0.1)',
        borderWidth: 1,
        callbacks: {
          title: function(context) {
            return context[0].label
          },
          label: function(context) {
            return `${context.parsed.y} completed tasks`
          }
        }
      }
    },
    scales: {
      x: {
        display: true,
        title: {
          display: true,
          text: 'Person',
          font: {
            size: 14,
            weight: 'bold'
          }
        },
        grid: {
          display: false
        }
      },
      y: {
        display: true,
        title: {
          display: true,
          text: 'Completed Tasks',
          font: {
            size: 14,
            weight: 'bold'
          }
        },
        beginAtZero: true,
        ticks: {
          stepSize: 1,
          precision: 0
        },
        grid: {
          color: 'rgba(0, 0, 0, 0.1)',
          drawBorder: false
        }
      }
    },
    animation: {
      duration: 1000,
      easing: 'easeInOutQuart'
    }
  }

  // Chart data
  const chartData = dashboardData ? {
    labels: dashboardData.chartData.map(item => item.personName),
    datasets: [
      {
        label: 'Completed Tasks',
        data: dashboardData.chartData.map(item => item.completedCount),
        backgroundColor: [
          'rgba(59, 130, 246, 0.8)', // Blue
          'rgba(16, 185, 129, 0.8)', // Green
          'rgba(245, 158, 11, 0.8)', // Yellow
          'rgba(239, 68, 68, 0.8)',  // Red
          'rgba(139, 92, 246, 0.8)', // Purple
          'rgba(236, 72, 153, 0.8)', // Pink
        ],
        borderColor: [
          'rgba(59, 130, 246, 1)',
          'rgba(16, 185, 129, 1)',
          'rgba(245, 158, 11, 1)',
          'rgba(239, 68, 68, 1)',
          'rgba(139, 92, 246, 1)',
          'rgba(236, 72, 153, 1)',
        ],
        borderWidth: 2,
        borderRadius: 4,
        borderSkipped: false,
      }
    ]
  } : null

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={onBack}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <ArrowLeft size={24} />
            </button>
            <h1 className="text-2xl font-bold text-gray-900">
              Completed Tasks Dashboard
            </h1>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="p-6">
        {/* Date Range Filters */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 mb-6">
          <div className="flex items-center gap-4 mb-4">
            <Calendar size={20} className="text-gray-600" />
            <h2 className="text-lg font-semibold text-gray-900">Date Range</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                className="input w-full"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                End Date
              </label>
              <input
                type="date"
                value={endDate}
                onChange={e => setEndDate(e.target.value)}
                className="input w-full"
              />
            </div>

            <div className="flex items-end">
              <button
                onClick={fetchDashboardData}
                disabled={loading || !startDate || !endDate}
                className="btn btn-primary w-full flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                    Loading...
                  </>
                ) : (
                  <>
                    <BarChart3 size={16} />
                    Generate Report
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Dashboard Content */}
        {dashboardData && (
          <div className="space-y-6">
            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Total Completed */}
              <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-green-100 rounded-lg">
                    <CheckCircle size={20} className="text-green-600" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-600">Total Completed</p>
                    <p className="text-2xl font-bold text-gray-900">
                      {dashboardData.totalCompleted}
                    </p>
                  </div>
                </div>
              </div>

              {/* Active Users */}
              <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-100 rounded-lg">
                    <Users size={20} className="text-blue-600" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-600">Active Users</p>
                    <p className="text-2xl font-bold text-gray-900">
                      {dashboardData.chartData.length}
                    </p>
                  </div>
                </div>
              </div>

              {/* Average per User */}
              <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-purple-100 rounded-lg">
                    <BarChart3 size={20} className="text-purple-600" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-600">Average per User</p>
                    <p className="text-2xl font-bold text-gray-900">
                      {dashboardData.chartData.length > 0
                        ? Math.round(
                            dashboardData.totalCompleted /
                              dashboardData.chartData.length
                          )
                        : 0}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Chart */}
            <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
              <div className="flex items-center gap-3 mb-6">
                <BarChart3 size={20} className="text-gray-600" />
                <h2 className="text-lg font-semibold text-gray-900">
                  Completed Tasks by Person
                </h2>
              </div>

              {/* Chart Container */}
              <div className="relative" style={{ height: '400px' }}>
                {chartData && (
                  <Bar 
                    data={chartData} 
                    options={chartOptions}
                  />
                )}
              </div>

              {/* Chart Legend */}
              <div className="mt-6 text-sm text-gray-600">
                <p>
                  Date Range: {startDate} to {endDate}
                </p>
                <p>Total completed tasks: {dashboardData.totalCompleted}</p>
              </div>
            </div>
          </div>
        )}

        {/* Empty State */}
        {!dashboardData && !loading && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-12 text-center">
            <BarChart3 size={48} className="mx-auto text-gray-400 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">
              No Data Available
            </h3>
            <p className="text-gray-600 mb-6">
              Select a date range and click "Generate Report" to view completed tasks
              data.
            </p>
            <button
              onClick={fetchDashboardData}
              disabled={!startDate || !endDate}
              className="btn btn-primary"
            >
              Generate Report
            </button>
          </div>
        )}
      </div>
    </div>
  )
}