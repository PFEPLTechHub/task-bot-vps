import React from 'react'
import { Settings, Clock, AlertTriangle } from 'lucide-react'

export function MaintenancePage({ message, showBypass, onBypass }) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-100 via-purple-50 to-pink-100 flex items-center justify-center p-4">
      <div className="max-w-2xl w-full">
        {/* Main Maintenance Card */}
        <div className="bg-white rounded-2xl shadow-2xl p-8 md:p-12 text-center space-y-6">
          {/* Icon */}
          <div className="flex justify-center">
            <div className="relative">
              <div className="absolute inset-0 bg-indigo-400 rounded-full blur-xl opacity-50 animate-pulse"></div>
              <div className="relative bg-gradient-to-br from-indigo-500 to-purple-600 p-6 rounded-full">
                <Settings className="w-16 h-16 text-white animate-spin-slow" />
              </div>
            </div>
          </div>

          {/* Title */}
          <div className="space-y-2">
            <h1 className="text-4xl md:text-5xl font-bold text-gray-900">
              Under Maintenance
            </h1>
            <div className="flex items-center justify-center gap-2 text-indigo-600">
              <Clock className="w-5 h-5" />
              <p className="text-lg font-medium">We'll be back soon</p>
            </div>
          </div>

          {/* Message */}
          <div className="py-4">
            <p className="text-lg text-gray-700 leading-relaxed">
              {message || 'We are currently performing maintenance. Please check back soon.'}
            </p>
          </div>

          {/* Info Box */}
          <div className="bg-gradient-to-r from-indigo-50 to-purple-50 rounded-xl p-6 border border-indigo-200">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-indigo-600 flex-shrink-0 mt-0.5" />
              <div className="text-left">
                <h3 className="font-semibold text-gray-900 mb-1">What's happening?</h3>
                <p className="text-sm text-gray-600">
                  Our team is working on improvements and updates to provide you with a better experience. 
                  We appreciate your patience!
                </p>
              </div>
            </div>
          </div>



          {/* Bypass button for specific admins only */}
          {showBypass && (
            <div className="pt-4 border-t border-gray-200">
              <button
                onClick={onBypass}
                className="px-6 py-3 bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-lg 
                         font-medium hover:from-indigo-700 hover:to-purple-700 transition-all
                         shadow-lg hover:shadow-xl transform hover:-translate-y-0.5"
              >
                Admin Bypass - Continue to Dashboard
              </button>
              <p className="text-xs text-gray-500 mt-2">
                You have authorized admin access
              </p>
            </div>
          )}

          {/* Loading dots animation */}
          <div className="flex justify-center gap-2 pt-4">
            <div className="w-3 h-3 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
            <div className="w-3 h-3 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
            <div className="w-3 h-3 bg-pink-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
          </div>
        </div>

        {/* Footer */}
        <div className="text-center mt-8 text-gray-600">
          <p className="text-sm">
            Need urgent help? Contact your system administrator
          </p>
        </div>
      </div>

      {/* Custom CSS for slow spin animation */}
      <style>{`
        @keyframes spin-slow {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(360deg);
          }
        }
        .animate-spin-slow {
          animation: spin-slow 3s linear infinite;
        }
      `}</style>
    </div>
  )
}

