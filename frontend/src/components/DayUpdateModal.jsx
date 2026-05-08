import React, { useMemo, useState } from 'react'
import { submitDayUpdate } from '../services/api'

function withinWindow(now = new Date()) {
  const url = new URL(window.location.href)
  const test = url.searchParams.get('test') === '1'
  if (test) return { allowed: true, overtime: false, label: 'Test Mode' }
  const m = now.getHours() * 60 + now.getMinutes()
  const inAfternoon = m >= 13*60 && m <= 14*60 + 30
  const inEvening = m >= 18*60 && m <= 19*60
  const overtime = (m > 14*60 && m <= 14*60 + 30) || (m > 18*60 + 30 && m <= 19*60)
  return { allowed: inAfternoon || inEvening, overtime, label: inAfternoon ? '1:00–2:30 PM' : '6:00–7:00 PM' }
}

export default function DayUpdateModal({ open, onClose, token, currentUser, toast }) {
  const [taskSummary, setTaskSummary] = useState('')
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const time = useMemo(() => withinWindow(), [])

  if (!open) return null

  const disabled = !time.allowed

  async function handleSubmit(e) {
    e.preventDefault()
    try {
      setSubmitting(true)
      const url = new URL(window.location.href)
      const test = url.searchParams.get('test') === '1'
      await submitDayUpdate({ taskSummary, reason, test }, token)
      toast && toast.success('Submitted')
      onClose()
    } catch (e) {
      toast && toast.error(e.message || 'Failed to submit')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Day Update</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-700">✕</button>
        </div>
        <div className="text-sm text-gray-600 mb-4">
          Window: {time.label} {time.overtime && <span className="text-amber-600 font-medium">(Overtime)</span>}
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Your Task</label>
            <input value={taskSummary} onChange={e=>setTaskSummary(e.target.value)} required className="input w-full" placeholder="What are you working on?" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">How much completed / Reason</label>
            <textarea value={reason} onChange={e=>setReason(e.target.value)} required rows={4} className="textarea w-full" placeholder="Details" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
            <button disabled={disabled || submitting} className={`btn ${disabled ? 'btn-secondary opacity-60' : 'btn-primary'}`}>{submitting ? 'Submitting...' : 'Submit'}</button>
          </div>
          {disabled && <div className="text-xs text-red-600">Submissions are locked outside the allowed time windows.</div>}
        </form>
      </div>
    </div>
  )
}


