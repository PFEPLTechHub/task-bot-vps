import React, { useState, useEffect } from 'react'
import { AlertTriangle, X, Clock } from 'lucide-react'

export function WarningBanner({ scheduledStart, onDismiss }) {
  const [timeLeft, setTimeLeft] = useState(0)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    const calculateTimeLeft = () => {
      if (!scheduledStart) return 0
      
      const now = new Date().getTime()
      const targetTime = new Date(scheduledStart).getTime()
      const diff = Math.max(0, targetTime - now)
      
      return Math.floor(diff / 1000) // seconds
    }

    // Initial calculation
    setTimeLeft(calculateTimeLeft())

    // Update every second
    const interval = setInterval(() => {
      const remaining = calculateTimeLeft()
      setTimeLeft(remaining)
      
      // If time's up, let parent component handle it
      if (remaining === 0) {
        clearInterval(interval)
      }
    }, 1000)

    return () => clearInterval(interval)
  }, [scheduledStart])

  const formatTime = (seconds) => {
    const minutes = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${minutes}:${secs.toString().padStart(2, '0')}`
  }

  const getUrgencyColor = () => {
    if (timeLeft <= 60) return 'from-red-500 to-red-600' // Last minute
    if (timeLeft <= 180) return 'from-orange-500 to-orange-600' // Last 3 minutes
    return 'from-yellow-500 to-yellow-600' // More than 3 minutes
  }

  const getTextColor = () => {
    if (timeLeft <= 60) return 'text-red-100'
    if (timeLeft <= 180) return 'text-orange-100'
    return 'text-yellow-100'
  }

  // Don't show if dismissed (but will reappear on next page load)
  if (dismissed) return null

  return (
    <div className={`fixed top-0 left-0 right-0 z-50 bg-gradient-to-r ${getUrgencyColor()} shadow-lg animate-slideDown`}>
      <div className="max-w-7xl mx-auto px-4 py-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1">
            <AlertTriangle className={`w-6 h-6 ${timeLeft <= 60 ? 'animate-pulse' : ''} text-white`} />
            <div className="flex-1">
              <p className="font-bold text-white text-sm md:text-base">
                ⚠️ Scheduled Maintenance Warning
              </p>
              <p className={`text-xs md:text-sm ${getTextColor()}`}>
                Website will enter maintenance mode soon. Please save your work!
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-4">
            {/* Countdown */}
            <div className="flex items-center gap-2 bg-white/20 backdrop-blur-sm rounded-lg px-4 py-2">
              <Clock className="w-5 h-5 text-white" />
              <div className="text-center">
                <div className="text-2xl font-bold text-white font-mono">
                  {formatTime(timeLeft)}
                </div>
                <div className="text-xs text-white/80">
                  remaining
                </div>
              </div>
            </div>
            
            {/* Dismiss button */}
            <button
              onClick={() => setDismissed(true)}
              className="p-2 hover:bg-white/20 rounded-lg transition-colors"
              title="Dismiss (will reappear on page refresh)"
            >
              <X className="w-5 h-5 text-white" />
            </button>
          </div>
        </div>
        
        {/* Progress bar */}
        <div className="mt-2 h-1 bg-white/30 rounded-full overflow-hidden">
          <div 
            className="h-full bg-white transition-all duration-1000 ease-linear"
            style={{ 
              width: `${Math.max(0, (timeLeft / (15 * 60)) * 100)}%` 
            }}
          />
        </div>
      </div>

      {/* Custom animations */}
      <style jsx>{`
        @keyframes slideDown {
          from {
            transform: translateY(-100%);
            opacity: 0;
          }
          to {
            transform: translateY(0);
            opacity: 1;
          }
        }
        .animate-slideDown {
          animation: slideDown 0.3s ease-out;
        }
      `}</style>
    </div>
  )
}

