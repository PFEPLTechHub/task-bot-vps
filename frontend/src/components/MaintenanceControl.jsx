import React, { useState, useEffect, useRef } from 'react'
import { getMaintenanceStatus, enableEmergencyMaintenance, disableMaintenanceMode, scheduleMaintenanceMode, cancelScheduledMaintenance, updateMaintenanceMessage } from '../services/api'
import { Power, AlertTriangle, CheckCircle, Lock, RefreshCw, Clock, Zap } from 'lucide-react'

export function MaintenanceControl() {
  const [loading, setLoading] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [maintenanceEnabled, setMaintenanceEnabled] = useState(false)
  const [isWarning, setIsWarning] = useState(false)
  const [isEmergency, setIsEmergency] = useState(false)
  const [scheduledStart, setScheduledStart] = useState(null)
  const [message, setMessage] = useState('We are currently performing maintenance. Please check back soon.')
  const [processing, setProcessing] = useState(false)
  const [lastChecked, setLastChecked] = useState(new Date())
  const [selectedMinutes, setSelectedMinutes] = useState(5)
  const [hasLocalChanges, setHasLocalChanges] = useState(false)
  const messageRef = useRef(message)
  const hasLocalChangesRef = useRef(false)

  const getAuthToken = () => {
    return sessionStorage.getItem('auth_token') || new URL(window.location.href).searchParams.get('token')
  }

  const checkAuthorization = async () => {
    try {
      const token = getAuthToken()
      if (!token) {
        setAuthorized(false)
        setLoading(false)
        return
      }

      // Verify token belongs to authorized user (1344633224)
      const response = await fetch(`/api/user/profile?token=${token}`)
      if (!response.ok) {
        setAuthorized(false)
        setLoading(false)
        return
      }

      const userData = await response.json()
      // API returns profile data nested in 'profile' object
      const telegramId = userData.profile?.telegram_id || userData.telegram_id
      if (telegramId === 1344633224) {
        setAuthorized(true)
      } else {
        setAuthorized(false)
      }
    } catch (error) {
      console.error('Authorization error:', error)
      setAuthorized(false)
    } finally {
      setLoading(false)
    }
  }

  const fetchMaintenanceStatus = async (skipMessageUpdate = false) => {
    try {
      const status = await getMaintenanceStatus()
      setMaintenanceEnabled(status.is_enabled)
      setIsWarning(status.is_warning)
      setIsEmergency(status.is_emergency)
      setScheduledStart(status.scheduled_start)
      // Only update message if user hasn't made local changes
      if (!skipMessageUpdate && !hasLocalChangesRef.current) {
        const serverMessage = status.message || 'We are currently performing maintenance. Please check back soon.'
        setMessage(serverMessage)
        messageRef.current = serverMessage
      }
      setLastChecked(new Date())
    } catch (error) {
      console.error('Error fetching maintenance status:', error)
    }
  }

  useEffect(() => {
    checkAuthorization()
    fetchMaintenanceStatus()

    // Auto-refresh status every 10 seconds (but don't overwrite user edits)
    const interval = setInterval(() => fetchMaintenanceStatus(true), 10000)
    return () => clearInterval(interval)
  }, [])

  const handleScheduleGraceful = async () => {
    if (!window.confirm(`Schedule Maintenance?\n\nUsers will see a countdown warning for ${selectedMinutes} minutes, then the site will enter maintenance mode.\n\nContinue?`)) {
      return
    }
    
    setProcessing(true)
    try {
      const token = getAuthToken()
      await scheduleMaintenanceMode(token, selectedMinutes, message)
      setHasLocalChanges(false)
      hasLocalChangesRef.current = false
      await fetchMaintenanceStatus(false)
      alert(`✅ Maintenance scheduled!\n\nUsers will see a warning banner with countdown.`)
    } catch (error) {
      alert('Error: ' + (error.message || 'Failed to schedule maintenance'))
    } finally {
      setProcessing(false)
    }
  }

  const handleEmergencyShutdown = async () => {
    if (!window.confirm('🚨 EMERGENCY SHUTDOWN?\n\nThis will IMMEDIATELY show maintenance page to ALL users.\nAny unsaved work may be lost.\n\nOnly use for critical issues!\n\nContinue?')) {
      return
    }
    
    // Double confirmation for emergency
    if (!window.confirm('⚠️ FINAL WARNING\n\nAre you absolutely sure you want to shut down the website RIGHT NOW?')) {
      return
    }
    
    setProcessing(true)
    try {
      const token = getAuthToken()
      await enableEmergencyMaintenance(token, message)
      setHasLocalChanges(false)
      hasLocalChangesRef.current = false
      await fetchMaintenanceStatus(false)
      alert('🚨 Emergency maintenance activated!')
    } catch (error) {
      alert('Error: ' + (error.message || 'Failed to enable emergency maintenance'))
    } finally {
      setProcessing(false)
    }
  }

  const handleCancelScheduled = async () => {
    if (!window.confirm('Cancel scheduled maintenance?\n\nThe warning banner will be removed from all users.\n\nContinue?')) {
      return
    }
    
    setProcessing(true)
    try {
      const token = getAuthToken()
      await cancelScheduledMaintenance(token)
      setHasLocalChanges(false)
      hasLocalChangesRef.current = false
      await fetchMaintenanceStatus(false)
      alert('✅ Scheduled maintenance cancelled!')
    } catch (error) {
      alert('Error: ' + (error.message || 'Failed to cancel maintenance'))
    } finally {
      setProcessing(false)
    }
  }

  const handleDisableMaintenance = async () => {
    if (!window.confirm('Enable website?\n\nThe site will be accessible to all users again.\n\nContinue?')) {
      return
    }
    
    setProcessing(true)
    try {
      const token = getAuthToken()
      await disableMaintenanceMode(token)
      setHasLocalChanges(false)
      hasLocalChangesRef.current = false
      await fetchMaintenanceStatus(false)
      alert('✅ Website is now live!')
    } catch (error) {
      alert('Error: ' + (error.message || 'Failed to disable maintenance'))
    } finally {
      setProcessing(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-800 to-black flex items-center justify-center">
        <div className="text-white text-xl">Loading...</div>
      </div>
    )
  }

  if (!authorized) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-800 to-black flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-red-900/30 border-2 border-red-500 rounded-2xl p-8 text-center">
          <Lock className="w-16 h-16 text-red-400 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-white mb-2">Access Denied</h1>
          <p className="text-red-200 mb-4">
            You are not authorized to access this page.
          </p>
          <p className="text-xs text-gray-400">
            This page is restricted to specific administrators only.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-800 to-black p-4 md:p-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2 px-4 py-2 bg-blue-500/20 border border-blue-400 rounded-full mb-4">
            <div className="w-2 h-2 bg-blue-400 rounded-full animate-pulse"></div>
            <span className="text-sm text-blue-300 font-medium">Emergency Control Panel</span>
          </div>
          <h1 className="text-4xl md:text-5xl font-bold text-white mb-2">
            🛠️ Maintenance Control
          </h1>
          <p className="text-gray-400">
            Quick access to enable or disable the website for all users
          </p>
        </div>

        {/* Current Status Card */}
        <div className={`rounded-2xl border-2 p-6 mb-6 ${
          maintenanceEnabled 
            ? 'bg-red-900/30 border-red-500' 
            : 'bg-green-900/30 border-green-500'
        }`}>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              {maintenanceEnabled ? (
                <AlertTriangle className="w-8 h-8 text-red-400 animate-pulse" />
              ) : (
                <CheckCircle className="w-8 h-8 text-green-400" />
              )}
              <div>
                <h2 className="text-2xl font-bold text-white">
                  {maintenanceEnabled ? 'Maintenance Mode ON' : 'Website is LIVE'}
                </h2>
                <p className={maintenanceEnabled ? 'text-red-300' : 'text-green-300'}>
                  {maintenanceEnabled 
                    ? '🔧 All users see maintenance page' 
                    : '✅ Website accessible to all users'}
                </p>
              </div>
            </div>
            <button
              onClick={() => fetchMaintenanceStatus()}
              className="p-2 rounded-lg bg-gray-700 hover:bg-gray-600 text-white transition"
              title="Refresh status"
            >
              <RefreshCw className="w-5 h-5" />
            </button>
          </div>
          
          <div className="text-xs text-gray-400">
            Last checked: {lastChecked.toLocaleTimeString()}
          </div>
        </div>

        {/* Warning Banner if scheduled */}
        {isWarning && scheduledStart && (
          <div className="bg-yellow-900/50 border-2 border-yellow-500 rounded-xl p-4 mb-6">
            <div className="flex items-center gap-3">
              <Clock className="w-6 h-6 text-yellow-400 animate-pulse" />
              <div>
                <h3 className="font-bold text-white">⏰ Maintenance Scheduled</h3>
                <p className="text-yellow-200 text-sm">
                  Users are seeing countdown warning. Site will enter maintenance at: {new Date(scheduledStart).toLocaleTimeString()}
                </p>
              </div>
            </div>
            <button
              onClick={handleCancelScheduled}
              disabled={processing}
              className="mt-3 px-4 py-2 bg-yellow-600 hover:bg-yellow-700 text-white rounded-lg font-medium transition disabled:opacity-50"
            >
              Cancel Scheduled Maintenance
            </button>
          </div>
        )}

        {/* Control Buttons - Two Mode System */}
        {!maintenanceEnabled ? (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
              {/* Mode 1: Graceful Maintenance (Default) */}
              <div className="bg-gradient-to-br from-blue-900/50 to-indigo-900/50 border-2 border-blue-500 rounded-xl p-6">
                <div className="flex items-center gap-3 mb-4">
                  <Clock className="w-8 h-8 text-blue-400" />
                  <div>
                    <h3 className="text-xl font-bold text-white">Graceful Maintenance</h3>
                    <p className="text-blue-200 text-sm">Recommended - With countdown warning</p>
                  </div>
                </div>
                
                <p className="text-gray-300 text-sm mb-4">
                  Users will see a warning banner with countdown timer, giving them time to save their work before maintenance begins.
                </p>
                
                {/* Time selector */}
                <div className="mb-4">
                  <label className="block text-white font-medium mb-2 text-sm">Countdown Time:</label>
                  <select
                    value={selectedMinutes}
                    onChange={(e) => setSelectedMinutes(parseInt(e.target.value))}
                    className="w-full px-4 py-2 bg-gray-800 border border-gray-600 rounded-lg text-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/50 outline-none"
                    disabled={processing}
                  >
                    <option value={5}>5 minutes</option>
                    <option value={10}>10 minutes</option>
                    <option value={15}>15 minutes</option>
                  </select>
                </div>
                
                <button
                  onClick={handleScheduleGraceful}
                  disabled={processing || isWarning}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:cursor-not-allowed text-white rounded-lg font-bold transition shadow-lg"
                >
                  {isWarning ? 'Already Scheduled' : `Schedule Maintenance (${selectedMinutes} min)`}
                </button>
              </div>

              {/* Mode 2: Emergency Maintenance */}
              <div className="bg-gradient-to-br from-red-900/50 to-orange-900/50 border-2 border-red-500 rounded-xl p-6">
                <div className="flex items-center gap-3 mb-4">
                  <Zap className="w-8 h-8 text-red-400" />
                  <div>
                    <h3 className="text-xl font-bold text-white">Emergency Shutdown</h3>
                    <p className="text-red-200 text-sm">Immediate - For critical issues</p>
                  </div>
                </div>
                
                <p className="text-gray-300 text-sm mb-4">
                  🚨 <strong>WARNING:</strong> Website will shut down IMMEDIATELY. Users may lose unsaved work. Only use for critical security issues or server problems.
                </p>
                
                <div className="bg-red-950/50 border border-red-700 rounded-lg p-3 mb-4">
                  <p className="text-red-200 text-xs">
                    ⚠️ This action requires double confirmation and should only be used in genuine emergencies.
                  </p>
                </div>
                
                <button
                  onClick={handleEmergencyShutdown}
                  disabled={processing}
                  className="w-full py-3 bg-red-600 hover:bg-red-700 disabled:bg-gray-700 disabled:cursor-not-allowed text-white rounded-lg font-bold transition shadow-lg animate-pulse-slow"
                >
                  🚨 EMERGENCY SHUTDOWN
                </button>
              </div>
            </div>
          </>
        ) : (
          /* Disable Maintenance Button */
          <div className="max-w-md mx-auto mb-6">
            <button
              onClick={handleDisableMaintenance}
              disabled={processing}
              className="w-full p-8 rounded-xl border-2 bg-green-900/50 border-green-500 hover:bg-green-900/70 hover:scale-105 cursor-pointer transition-all disabled:opacity-50"
            >
              <CheckCircle className="w-16 h-16 mx-auto mb-3 text-green-400" />
              <h3 className="text-2xl font-bold mb-2 text-white">
                Enable Website
              </h3>
              <p className="text-sm text-green-300">
                Restore normal access for all users
              </p>
            </button>
          </div>
        )}

        {/* Message Editor */}
        <div className="bg-gray-800/50 border border-gray-700 rounded-xl p-6">
          <label className="block text-white font-semibold mb-2">
            Maintenance Message
          </label>
          <textarea
            value={message}
            onChange={(e) => {
              setMessage(e.target.value)
              setHasLocalChanges(true)
              hasLocalChangesRef.current = true
              messageRef.current = e.target.value
            }}
            className="w-full px-4 py-3 bg-gray-900 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/50 outline-none transition"
            rows="3"
            placeholder="Enter message to display during maintenance..."
          />
          <div className="flex items-center justify-between mt-3">
            <p className="text-xs text-gray-400">
              This message will be shown to users during maintenance
            </p>
            <button
              onClick={async () => {
                setProcessing(true)
                try {
                  const token = getAuthToken()
                  await updateMaintenanceMessage(token, message)
                  setHasLocalChanges(false)
                  hasLocalChangesRef.current = false
                  messageRef.current = message
                  alert('✅ Message updated successfully!')
                  await fetchMaintenanceStatus(false)
                } catch (error) {
                  alert('Error: ' + error.message)
                } finally {
                  setProcessing(false)
                }
              }}
              disabled={processing || !hasLocalChanges}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:cursor-not-allowed text-white rounded-lg text-sm font-medium transition"
            >
              Update Message
            </button>
          </div>
        </div>

        {/* Info Footer */}
        <div className="mt-8 p-4 bg-blue-900/20 border border-blue-700 rounded-lg">
          <p className="text-sm text-blue-300 text-center">
            ℹ️ Only you (telegram ID: 1344633224) can access this page and bypass maintenance mode
          </p>
        </div>
      </div>

      {/* Processing Overlay */}
      {processing && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-gray-800 border border-gray-700 rounded-xl p-6 text-center">
            <RefreshCw className="w-8 h-8 text-blue-400 animate-spin mx-auto mb-3" />
            <p className="text-white font-medium">Processing...</p>
          </div>
        </div>
      )}
    </div>
  )
}

