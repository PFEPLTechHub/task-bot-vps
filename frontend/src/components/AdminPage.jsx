import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { fetchAdminOverview, createAdminInvite, assignInvitedToManager, saveInvitedNonTeam, createManagerInvite, updateInvitedUser, updateUser, deleteInvitedUser, checkWebUserIdAvailability, createBulkInvites, validateBulkData } from '../services/api'
import * as XLSX from 'xlsx'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_REGEX = /^\d{10}$/

const sanitizePhoneForValidation = (value) => {
  if (typeof value !== 'string') return ''
  // Remove all non-digit characters for validation
  return value.replace(/\D/g, '')
}

const isValidEmailFormat = (email) => {
  if (!email || typeof email !== 'string') return false
  return EMAIL_REGEX.test(email.trim())
}

const isValidPhoneFormat = (phone) => {
  if (!phone || typeof phone !== 'string') return true // Empty is ok
  const sanitized = sanitizePhoneForValidation(phone)
  return sanitized === '' || PHONE_REGEX.test(sanitized)
}

export function AdminPage({ onBack, token, showToast }) {
  const [loading, setLoading] = useState(true)
  const [allowed, setAllowed] = useState(false)
  const [columns, setColumns] = useState([]) // [{ manager, employees: [] }]
  const [invited, setInvited] = useState([])
  const [showAdd, setShowAdd] = useState(false)
  const [showAddManager, setShowAddManager] = useState(false)
  const [form, setForm] = useState({ first_name: '', last_name: '', email: '', phone: '', web_user_id: '', web_password: '', manager_id: '' })
  const [managerForm, setManagerForm] = useState({ first_name: '', last_name: '', email: '', phone: '', web_user_id: '', web_password: '' })
  const [dragItem, setDragItem] = useState(null) // { type: 'invited', id }
  const [editingItem, setEditingItem] = useState(null) // { type: 'manager'|'employee'|'invited', data: {...} }
  const [isSavingInvite, setIsSavingInvite] = useState(false)
  const [isSavingNonTeam, setIsSavingNonTeam] = useState(false)
  const [isSavingManagerInvite, setIsSavingManagerInvite] = useState(false)
  const [webIdError, setWebIdError] = useState('') // For Add Non-team form
  const [managerWebIdError, setManagerWebIdError] = useState('') // For Add Manager form
  const [editWebIdError, setEditWebIdError] = useState('') // For Edit form
  const [showBulkUpload, setShowBulkUpload] = useState(false)
  const [bulkUploadStep, setBulkUploadStep] = useState(1) // 1: select manager, 2: upload file, 3: review
  const [bulkManagerId, setBulkManagerId] = useState('')
  const [bulkData, setBulkData] = useState([])
  const [isSendingBulkInvites, setIsSendingBulkInvites] = useState(false)

  const savingInviteRef = useRef(false)
  const savingNonTeamRef = useRef(false)
  const savingManagerInviteRef = useRef(false)
  const checkIdTimeoutRef = useRef(null)

  // Filter out "No Person" and empty entries from invited users
  const filteredInvited = useMemo(() => {
    return invited.filter(n => {
      if (!n.first_name || n.first_name.trim() === '') return false
      const lowerName = n.first_name.toLowerCase()
      if (lowerName === 'no person' || lowerName === 'no_person') return false
      const lowerEmail = (n.email || '').toLowerCase()
      if (lowerEmail.includes('no') && lowerEmail.includes('person')) return false
      return true
    })
  }, [invited])

  // Debounced function to check web_user_id availability
  const checkWebUserId = useCallback(async (webUserId, excludeId, excludeType, setErrorFn) => {
    if (checkIdTimeoutRef.current) {
      clearTimeout(checkIdTimeoutRef.current)
    }

    if (!webUserId || webUserId.trim() === '') {
      setErrorFn('')
      return
    }

    checkIdTimeoutRef.current = setTimeout(async () => {
      try {
        const result = await checkWebUserIdAvailability(webUserId.trim(), excludeId, excludeType, token)
        if (!result.available) {
          setErrorFn(result.message || 'This ID is already in use')
        } else {
          setErrorFn('')
        }
      } catch (err) {
        console.error('Error checking web user ID:', err)
      }
    }, 500) // 500ms debounce
  }, [token])

  useEffect(() => {
    let mounted = true
    ;(async () => {
      setLoading(true)
      try {
        const data = await fetchAdminOverview(token)
        if (!mounted) return
        setAllowed(!!data.allowed)
        if (data.allowed) {
          setColumns(data.data || [])
          setInvited(data.invited || [])
        }
      } catch (e) {
        setAllowed(false)
      } finally {
        setLoading(false)
      }
    })()
    return () => { mounted = false }
  }, [token])

  const handleCreateInvite = async (e) => {
    e.preventDefault()
    const emailValue = (form.email || '').trim()
    const phoneValue = (form.phone || '').trim()

    if (!EMAIL_REGEX.test(emailValue)) {
      showToast && showToast('Please enter a valid email address.', 'error')
      return
    }

    const sanitizedPhone = sanitizePhoneForValidation(phoneValue)
    if (phoneValue && !PHONE_REGEX.test(sanitizedPhone)) {
      showToast && showToast('Phone number must be 10 digits.', 'error')
      return
    }

    // Check for duplicate web_user_id before submitting
    if (webIdError) {
      showToast && showToast('Please fix the ID error before submitting.', 'error')
      return
    }

    if (savingInviteRef.current) return
    savingInviteRef.current = true
    setIsSavingInvite(true)
    try {
      const payload = {
        first_name: form.first_name?.trim() || '',
        last_name: form.last_name?.trim() || '',
        email: emailValue,
        phone: sanitizedPhone || null,
        web_user_id: form.web_user_id?.trim() || null,
        web_password: form.web_password?.trim() || null,
        manager_id: form.manager_id ? parseInt(form.manager_id, 10) : null
      }
      const res = await createAdminInvite(payload, token)
      setInvited((prev) => [res.invited, ...prev])
      setShowAdd(false)
      setForm({ first_name: '', last_name: '', email: '', phone: '', web_user_id: '', web_password: '', manager_id: '' })
      showToast && showToast('Invitation sent', 'success')
    } catch (err) {
      const errorMessage = err?.message || err?.error || (typeof err === 'string' ? err : 'Failed to send invite')
      showToast && showToast(errorMessage, 'error')
    } finally {
      savingInviteRef.current = false
      setIsSavingInvite(false)
    }
  }

  const handleSaveOnly = async (e) => {
    e.preventDefault()
    const emailValue = (form.email || '').trim()
    const phoneValue = (form.phone || '').trim()

    if (!EMAIL_REGEX.test(emailValue)) {
      showToast && showToast('Please enter a valid email address.', 'error')
      return
    }

    const sanitizedPhone = sanitizePhoneForValidation(phoneValue)
    if (phoneValue && !PHONE_REGEX.test(sanitizedPhone)) {
      showToast && showToast('Phone number must be 10 digits.', 'error')
      return
    }

    // Check for duplicate web_user_id before submitting
    if (webIdError) {
      showToast && showToast('Please fix the ID error before submitting.', 'error')
      return
    }

    if (savingNonTeamRef.current) return
    savingNonTeamRef.current = true
    setIsSavingNonTeam(true)
    try {
      const payload = {
        first_name: form.first_name?.trim() || '',
        last_name: form.last_name?.trim() || '',
        email: emailValue,
        phone: sanitizedPhone || null,
        web_user_id: form.web_user_id?.trim() || null,
        web_password: form.web_password?.trim() || null
      }
      const res = await saveInvitedNonTeam(payload, token)
      setInvited((prev) => [res.invited, ...prev])
      setShowAdd(false)
      setForm({ first_name: '', last_name: '', email: '', phone: '', web_user_id: '', web_password: '', manager_id: '' })
      showToast && showToast('Saved to Non-team members', 'success')
    } catch (err) {
      const errorMessage = err?.message || err?.error || (typeof err === 'string' ? err : 'Failed to save non-team member')
      showToast && showToast(errorMessage, 'error')
    } finally {
      savingNonTeamRef.current = false
      setIsSavingNonTeam(false)
    }
  }

  const handleFileUpload = (e) => {
    const file = e.target.files[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (evt) => {
      try {
        const data = evt.target.result
        const workbook = XLSX.read(data, { type: 'binary' })
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]]
        const rawRows = XLSX.utils.sheet_to_json(firstSheet)

        // Normalize keys by trimming spaces from all column headers
        const rows = rawRows.map(row => {
          const normalizedRow = {}
          Object.keys(row).forEach(key => {
            const trimmedKey = key.trim()
            normalizedRow[trimmedKey] = row[key]
          })
          return normalizedRow
        })

        // Debug: Log what we received from Excel
        console.log('Excel rows parsed (normalized):', rows)
        if (rows.length > 0) {
          console.log('First row keys:', Object.keys(rows[0]))
          console.log('First row data:', rows[0])
        }

        // Helper function to find value from row with flexible key matching
        const getValue = (row, ...keys) => {
          for (const key of keys) {
            if (row.hasOwnProperty(key) && row[key] !== null && row[key] !== undefined) {
              return row[key]
            }
          }
          return ''
        }

        // Map Excel columns to our format
        const mappedData = rows.map((row, index) => ({
          id: `temp-${index}`,
          first_name: getValue(row, 'first name', 'First Name', 'first_name', 'firstname', 'FIRST NAME', 'First name'),
          last_name: getValue(row, 'last name', 'Last Name', 'last_name', 'lastname', 'LAST NAME', 'Last name'),
          email: getValue(row, 'email', 'Email', 'EMAIL', 'e-mail', 'E-mail'),
          phone: getValue(row, 'phone', 'Phone', 'PHONE', 'phone number', 'Phone Number'),
          web_user_id: getValue(row, 'id', 'ID', 'Id', 'user_id', 'user id', 'User ID', 'userid', 'username', 'Username'),
          web_password: getValue(row, 'password', 'Password', 'PASSWORD', 'pass', 'Pass', 'PASS', 'pwd'),
          valid: true,
          error: ''
        }))

        // Debug: Log mapped data before validation
        console.log('Mapped data before validation:', mappedData)

        // Validate each row - basic validation first
        mappedData.forEach(item => {
          // Ensure all fields are strings
          item.first_name = String(item.first_name || '')
          item.last_name = String(item.last_name || '')
          item.email = String(item.email || '')
          item.phone = String(item.phone || '')
          item.web_user_id = String(item.web_user_id || '')
          item.web_password = String(item.web_password || '')
          
          if (!item.first_name.trim()) {
            item.valid = false
            item.error = 'First name is required'
          } else if (!item.email.trim()) {
            item.valid = false
            item.error = 'Email is required'
          } else if (!isValidEmailFormat(item.email)) {
            item.valid = false
            item.error = 'Invalid email format'
          } else if (item.phone && !isValidPhoneFormat(item.phone)) {
            item.valid = false
            item.error = 'Phone must be 10 digits'
          }
        })

        // Check for duplicates within uploaded data
        const emailMap = new Map()
        const phoneMap = new Map()
        const idMap = new Map()

        mappedData.forEach((item, index) => {
          // Check duplicate emails
          if (item.email && item.email.trim()) {
            const email = item.email.trim().toLowerCase()
            if (emailMap.has(email)) {
              item.valid = false
              item.error = `Duplicate email (row ${emailMap.get(email) + 1})`
            } else {
              emailMap.set(email, index)
            }
          }

          // Check duplicate phones
          if (item.phone && item.phone.trim()) {
            const phone = sanitizePhoneForValidation(item.phone)
            if (phone && phoneMap.has(phone)) {
              if (item.valid) {
                item.valid = false
                item.error = `Duplicate phone (row ${phoneMap.get(phone) + 1})`
              }
            } else if (phone) {
              phoneMap.set(phone, index)
            }
          }

          // Check duplicate IDs
          if (item.web_user_id && item.web_user_id.trim()) {
            const id = item.web_user_id.trim().toLowerCase()
            if (idMap.has(id)) {
              if (item.valid) {
                item.valid = false
                item.error = `Duplicate ID (row ${idMap.get(id) + 1})`
              }
            } else {
              idMap.set(id, index)
            }
          }
        })

        // Now validate against database
        const validateAgainstDatabase = async () => {
          try {
            // Collect all unique emails, phones, and IDs to check
            const dataToValidate = mappedData
              .filter(item => item.valid) // Only validate items that passed basic checks
              .map(item => ({
                email: item.email.trim().toLowerCase(),
                phone: sanitizePhoneForValidation(item.phone) || null,
                web_user_id: item.web_user_id.trim() || null
              }))

            if (dataToValidate.length === 0) {
              setBulkData(mappedData)
              setBulkUploadStep(3)
              return
            }

            const result = await validateBulkData(dataToValidate, token)

            // Debug: Log conflicts from database
            console.log('Database conflicts:', result.conflicts)

            // Mark items as invalid if they exist in database
            if (result.conflicts) {
              result.conflicts.forEach(conflict => {
                let item = null
                
                // Match based on conflict type
                if (conflict.type === 'email') {
                  item = mappedData.find(m => 
                    m.email.trim().toLowerCase() === conflict.email?.toLowerCase()
                  )
                } else if (conflict.type === 'phone') {
                  item = mappedData.find(m => 
                    sanitizePhoneForValidation(m.phone) === conflict.phone
                  )
                } else if (conflict.type === 'id') {
                  item = mappedData.find(m => 
                    m.web_user_id.trim().toLowerCase() === conflict.web_user_id?.toLowerCase()
                  )
                }
                
                if (item && item.valid) {
                  item.valid = false
                  if (conflict.type === 'email') {
                    item.error = 'Email already exists'
                  } else if (conflict.type === 'phone') {
                    item.error = 'Phone already exists'
                  } else if (conflict.type === 'id') {
                    item.error = 'ID already exists'
                  }
                }
              })
            }

            setBulkData(mappedData)
            setBulkUploadStep(3)
          } catch (err) {
            console.error('Database validation error:', err)
            // Continue anyway, show the data
            setBulkData(mappedData)
            setBulkUploadStep(3)
          }
        }

        validateAgainstDatabase()
      } catch (err) {
        showToast && showToast('error', 'Failed to parse Excel file', err.message)
      }
    }
    reader.readAsBinaryString(file)
  }

  const handleSendBulkInvites = async () => {
    const validData = bulkData.filter(item => item.valid)
    if (validData.length === 0) {
      showToast && showToast('error', 'No valid data', 'Please fix all errors before sending invites')
      return
    }

    setIsSendingBulkInvites(true)
    try {
      const payload = validData.map(item => ({
        first_name: item.first_name.trim(),
        last_name: item.last_name.trim(),
        email: item.email.trim(),
        phone: sanitizePhoneForValidation(item.phone) || null,
        web_user_id: item.web_user_id?.trim() || null,
        web_password: item.web_password?.trim() || null,
        manager_id: parseInt(bulkManagerId, 10)
      }))

      await createBulkInvites(payload, token)
      
      // Refresh data
      const data = await fetchAdminOverview(token)
      setColumns(data.data || [])
      setInvited(data.invited || [])
      
      // Reset and close
      setShowBulkUpload(false)
      setBulkUploadStep(1)
      setBulkManagerId('')
      setBulkData([])
      
      showToast && showToast('success', 'Bulk Invites Sent', `Successfully sent ${validData.length} invites`)
    } catch (err) {
      const errorMessage = err?.message || err?.error || (typeof err === 'string' ? err : 'Failed to send bulk invites')
      showToast && showToast('error', 'Bulk Upload Failed', errorMessage)
    } finally {
      setIsSendingBulkInvites(false)
    }
  }

  const onDragStart = (item) => setDragItem(item)
  const onDropOnManager = async (managerId) => {
    if (!dragItem || dragItem.type !== 'invited') return
    try {
      await assignInvitedToManager(dragItem.id, managerId, token)
      setInvited((prev) => prev.map(x => x.id === dragItem.id ? { ...x, manager_id: managerId } : x))
      showToast && showToast('Assigned to manager', 'success')
    } catch (e) {
      const errorMessage = e?.message || e?.error || (typeof e === 'string' ? e : 'Failed to assign user to manager')
      showToast && showToast(errorMessage, 'error')
    } finally {
      setDragItem(null)
    }
  }

  const skeleton = (
    <div className="animate-pulse p-6 space-y-4">
      <div className="h-6 bg-gray-200 rounded w-48" />
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 space-y-3">
            <div className="h-5 bg-gray-200 rounded w-40" />
            {Array.from({ length: 4 }).map((__, j) => (
              <div key={j} className="h-10 bg-gray-100 rounded" />
            ))}
          </div>
        ))}
      </div>
    </div>
  )

  if (loading) return skeleton
  if (!allowed) return <div className="p-6 text-gray-600">Not authorized</div>

  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white">
      {/* Header */}
      <div className="sticky top-0 z-10 backdrop-blur supports-[backdrop-filter]:bg-white/60 bg-white/90 border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button className="px-3 py-2 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700" onClick={onBack}>Back</button>
            <h1 className="text-lg font-semibold text-gray-900">Admin</h1>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700">Managers {columns.length}</span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700">Non-team {filteredInvited.length}</span>
          </div>
          <div className="flex gap-2">
            <button className="px-3 py-2 rounded-lg bg-green-600 text-white hover:bg-green-700" onClick={() => setShowBulkUpload(true)}>Bulk Upload</button>
            <button className="px-3 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700" onClick={() => setShowAddManager(true)}>Add Manager</button>
            <button className="px-3 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700" onClick={() => setShowAdd(true)}>Add Non-team Member</button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-4 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5 items-start">
          {/* Non-team column */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="font-semibold text-gray-900">Non-team members</div>
              <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">{filteredInvited.length}</span>
            </div>
            <div className="space-y-2 max-h-[70vh] overflow-auto pr-1">
              {filteredInvited.map(n => (
                <div
                  key={n.id}
                  onClick={() => setEditingItem({ type: 'invited', data: n })}
                  draggable
                  onDragStart={() => onDragStart({ type: 'invited', id: n.id })}
                  className="group border border-gray-200 hover:border-blue-300 rounded-lg p-3 cursor-pointer transition bg-white hover:bg-blue-50">
                  <div className="text-sm font-medium text-gray-900 flex items-center justify-between">
                    <span>{n.first_name} {n.last_name || ''}</span>
                    <span className="text-[10px] text-gray-500">Drag to a manager →</span>
                  </div>
                  <div className="text-xs text-gray-500 mt-1 truncate">{n.email}{n.phone ? ` • ${n.phone}` : ''}</div>
                </div>
              ))}
              {filteredInvited.length === 0 && (
                <div className="text-sm text-gray-500 bg-gray-50 border border-dashed border-gray-200 rounded-lg p-4">
                  Saved non-team members will appear here.
                </div>
              )}
            </div>
          </div>

          {/* Managers columns */}
          <div className="lg:col-span-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {columns
              .slice()
              .sort((a, b) => (a.manager.first_name || '').localeCompare(b.manager.first_name || ''))
              .map(({ manager, employees }) => (
                <div key={manager.id}
                   onDragOver={(e) => e.preventDefault()}
                   onDrop={() => onDropOnManager(manager.id)}
                   className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 min-h-40 transition">
                <div className="flex items-center justify-between mb-3">
                  <div 
                    onClick={() => setEditingItem({ type: 'manager', data: manager })}
                    className="font-semibold text-gray-900 cursor-pointer hover:text-blue-600 transition">{manager.first_name || manager.username || 'Manager'} {manager.last_name || ''}</div>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">{employees.length}</span>
                </div>
                <div className="border-t border-gray-200 my-2"></div>
                <div className="space-y-2 max-h-[70vh] overflow-auto pr-1">
                  {employees.map(emp => (
                    <div 
                      key={emp.id} 
                      onClick={() => setEditingItem({ type: 'employee', data: emp })}
                      className="border border-gray-200 rounded-lg p-3 bg-gray-50 hover:bg-gray-100 transition cursor-pointer">
                      <div className="text-sm text-gray-900">{emp.first_name || emp.username || 'Employee'} {emp.last_name || ''}</div>
                    </div>
                  ))}
                  {employees.length === 0 && (
                    <div className="text-sm text-gray-500 bg-gray-50 border border-dashed border-gray-200 rounded-lg p-4">
                      No employees yet. Drop a non-team member here to invite.
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {showAdd && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center">
          <div className="bg-white rounded-lg w-full max-w-md p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="font-semibold">Add Non-team Member</div>
              <button className="text-sm" onClick={() => {
                setShowAdd(false)
                setWebIdError('')
              }}>Close</button>
            </div>
            <form onSubmit={handleCreateInvite} className="space-y-3">
              <div>
                <label className="block text-sm mb-1">First name</label>
                <input className="w-full border rounded px-2 py-1" value={form.first_name} onChange={e => setForm({ ...form, first_name: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm mb-1">Last name</label>
                <input className="w-full border rounded px-2 py-1" value={form.last_name} onChange={e => setForm({ ...form, last_name: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm mb-1">Email</label>
                <input type="email" className="w-full border rounded px-2 py-1" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} required />
              </div>
              <div>
                <label className="block text-sm mb-1">Phone</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  placeholder="10-digit number"
                  className="w-full border rounded px-2 py-1"
                  value={form.phone}
                  onChange={e => setForm({ ...form, phone: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm mb-1">ID</label>
                <input
                  type="text"
                  placeholder="Username for web access"
                  className={`w-full border rounded px-2 py-1 ${webIdError ? 'border-red-500' : ''}`}
                  value={form.web_user_id}
                  onChange={e => {
                    const value = e.target.value
                    setForm({ ...form, web_user_id: value })
                    checkWebUserId(value, null, null, setWebIdError)
                  }}
                />
                {webIdError && (
                  <div className="text-red-600 text-xs mt-1">{webIdError}</div>
                )}
              </div>
              <div>
                <label className="block text-sm mb-1">Password</label>
                <input
                  type="password"
                  placeholder="Password for web access"
                  className="w-full border rounded px-2 py-1"
                  value={form.web_password}
                  onChange={e => setForm({ ...form, web_password: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm mb-1">Assign Manager (optional)</label>
                <select className="w-full border rounded px-2 py-1" value={form.manager_id} onChange={e => setForm({ ...form, manager_id: e.target.value })}>
                  <option value="">— None —</option>
                  {columns.map(({ manager }) => (
                    <option key={manager.id} value={manager.id}>{manager.first_name || manager.username || 'Manager'}</option>
                  ))}
                </select>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" className="px-3 py-2" onClick={() => {
                  setShowAdd(false)
                  setWebIdError('')
                }}>Cancel</button>
                <button
                  type="button"
                  className={`px-3 py-2 rounded ${
                    isSavingNonTeam || 
                    webIdError ||
                    !form.first_name?.trim() ||
                    !form.email?.trim() ||
                    !isValidEmailFormat(form.email) ||
                    !isValidPhoneFormat(form.phone)
                      ? 'bg-gray-300 text-gray-600 cursor-not-allowed' 
                      : 'bg-gray-700 text-white hover:bg-gray-800'
                  }`}
                  onClick={handleSaveOnly}
                  disabled={
                    isSavingNonTeam || 
                    webIdError ||
                    !form.first_name?.trim() ||
                    !form.email?.trim() ||
                    !isValidEmailFormat(form.email) ||
                    !isValidPhoneFormat(form.phone)
                  }
                >
                  {isSavingNonTeam ? 'Saving...' : 'Save'}
                </button>
                <button
                  type="submit"
                  disabled={
                    !form.manager_id || 
                    isSavingInvite || 
                    webIdError || 
                    !form.first_name?.trim() ||
                    !form.email?.trim() || 
                    !isValidEmailFormat(form.email) ||
                    !isValidPhoneFormat(form.phone)
                  }
                  className={`px-3 py-2 rounded ${
                    form.manager_id && 
                    !isSavingInvite && 
                    !webIdError && 
                    form.first_name?.trim() &&
                    form.email?.trim() && 
                    isValidEmailFormat(form.email) &&
                    isValidPhoneFormat(form.phone)
                      ? 'bg-blue-600 text-white hover:bg-blue-700' 
                      : 'bg-gray-300 text-gray-600 cursor-not-allowed'
                  }`}
                  title={
                    webIdError ? 'Please fix the ID error first' : 
                    !form.manager_id ? 'Please select a manager' : 
                    !form.first_name?.trim() ? 'First name is required' :
                    !form.email?.trim() ? 'Email is required' :
                    !isValidEmailFormat(form.email) ? 'Please enter a valid email' :
                    !isValidPhoneFormat(form.phone) ? 'Phone must be 10 digits' : ''
                  }
                >
                  {isSavingInvite ? 'Sending...' : 'Send Invite'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showAddManager && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center">
          <div className="bg-white rounded-lg w-full max-w-md p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="font-semibold">Add Manager</div>
              <button className="text-sm" onClick={() => {
                setShowAddManager(false)
                setManagerWebIdError('')
              }}>Close</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                const emailValue = (managerForm.email || '').trim()
                const phoneValue = (managerForm.phone || '').trim()

                if (!EMAIL_REGEX.test(emailValue)) {
                  showToast && showToast('Please enter a valid email address.', 'error')
                  return
                }

                const sanitizedPhone = sanitizePhoneForValidation(phoneValue)
                if (phoneValue && !PHONE_REGEX.test(sanitizedPhone)) {
                  showToast && showToast('Phone number must be 10 digits.', 'error')
                  return
                }

                // Check for duplicate web_user_id before submitting
                if (managerWebIdError) {
                  showToast && showToast('Please fix the ID error before submitting.', 'error')
                  return
                }

                if (savingManagerInviteRef.current) return
                savingManagerInviteRef.current = true
                setIsSavingManagerInvite(true)
                try {
                  const payload = {
                    first_name: managerForm.first_name?.trim() || '',
                    last_name: managerForm.last_name?.trim() || '',
                    email: emailValue,
                    phone: sanitizedPhone || null,
                    web_user_id: managerForm.web_user_id?.trim() || null,
                    web_password: managerForm.web_password?.trim() || null
                  }
                  await createManagerInvite(payload, token)
                  setShowAddManager(false)
                  setManagerForm({ first_name: '', last_name: '', email: '', phone: '', web_user_id: '', web_password: '' })
                  showToast && showToast('Manager invite sent', 'success')
                } catch (err) {
                  const errorMessage = err?.message || err?.error || (typeof err === 'string' ? err : 'Failed to invite manager')
                  showToast && showToast(errorMessage, 'error')
                } finally {
                  savingManagerInviteRef.current = false
                  setIsSavingManagerInvite(false)
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-sm mb-1">First name</label>
                <input className="w-full border rounded px-2 py-1" value={managerForm.first_name} onChange={e => setManagerForm({ ...managerForm, first_name: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm mb-1">Last name</label>
                <input className="w-full border rounded px-2 py-1" value={managerForm.last_name} onChange={e => setManagerForm({ ...managerForm, last_name: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm mb-1">Email</label>
                <input type="email" required className="w-full border rounded px-2 py-1" value={managerForm.email} onChange={e => setManagerForm({ ...managerForm, email: e.target.value })} />
              </div>
              <div>
                <label className="block text-sm mb-1">Phone</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  placeholder="10-digit number"
                  className="w-full border rounded px-2 py-1"
                  value={managerForm.phone}
                  onChange={e => setManagerForm({ ...managerForm, phone: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm mb-1">ID</label>
                <input
                  type="text"
                  placeholder="Username for web access"
                  className={`w-full border rounded px-2 py-1 ${managerWebIdError ? 'border-red-500' : ''}`}
                  value={managerForm.web_user_id}
                  onChange={e => {
                    const value = e.target.value
                    setManagerForm({ ...managerForm, web_user_id: value })
                    checkWebUserId(value, null, null, setManagerWebIdError)
                  }}
                />
                {managerWebIdError && (
                  <div className="text-red-600 text-xs mt-1">{managerWebIdError}</div>
                )}
              </div>
              <div>
                <label className="block text-sm mb-1">Password</label>
                <input
                  type="password"
                  placeholder="Password for web access"
                  className="w-full border rounded px-2 py-1"
                  value={managerForm.web_password}
                  onChange={e => setManagerForm({ ...managerForm, web_password: e.target.value })}
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" className="px-3 py-2" onClick={() => {
                  setShowAddManager(false)
                  setManagerWebIdError('')
                }}>Cancel</button>
                <button
                  type="submit"
                  disabled={
                    isSavingManagerInvite || 
                    managerWebIdError || 
                    !managerForm.first_name?.trim() || 
                    !managerForm.email?.trim() || 
                    !isValidEmailFormat(managerForm.email) ||
                    !isValidPhoneFormat(managerForm.phone)
                  }
                  className={`px-3 py-2 rounded ${
                    !isSavingManagerInvite && 
                    !managerWebIdError && 
                    managerForm.first_name?.trim() && 
                    managerForm.email?.trim() && 
                    isValidEmailFormat(managerForm.email) &&
                    isValidPhoneFormat(managerForm.phone)
                      ? 'bg-indigo-600 text-white hover:bg-indigo-700' 
                      : 'bg-gray-300 text-gray-600 cursor-not-allowed'
                  }`}
                  title={
                    managerWebIdError ? 'Please fix the ID error first' : 
                    !managerForm.first_name?.trim() ? 'First name is required' : 
                    !managerForm.email?.trim() ? 'Email is required' :
                    !isValidEmailFormat(managerForm.email) ? 'Please enter a valid email' :
                    !isValidPhoneFormat(managerForm.phone) ? 'Phone must be 10 digits' : ''
                  }
                >
                  {isSavingManagerInvite ? 'Sending...' : 'Send Invite'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showBulkUpload && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-20">
          <div className="bg-white rounded-lg w-full max-w-4xl p-6 max-h-[90vh] overflow-auto">
            <div className="flex items-center justify-between mb-4">
              <div className="font-semibold text-lg">Bulk Upload</div>
              <button className="text-sm text-gray-600 hover:text-gray-900" onClick={() => {
                setShowBulkUpload(false)
                setBulkUploadStep(1)
                setBulkManagerId('')
                setBulkData([])
              }}>Close</button>
            </div>

            {/* Step 1: Select Manager */}
            {bulkUploadStep === 1 && (
              <div className="space-y-4">
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <h3 className="font-medium text-blue-900 mb-2">Step 1: Select Manager</h3>
                  <p className="text-sm text-blue-700">Select a manager to assign all uploaded employees to.</p>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">Manager</label>
                  <select 
                    className="w-full border rounded-lg px-3 py-2" 
                    value={bulkManagerId} 
                    onChange={e => setBulkManagerId(e.target.value)}
                  >
                    <option value="">— Select a Manager —</option>
                    {columns.map(({ manager }) => (
                      <option key={manager.id} value={manager.id}>
                        {manager.first_name || manager.username || 'Manager'} {manager.last_name || ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-4">
                  <button 
                    className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
                    onClick={() => {
                      setShowBulkUpload(false)
                      setBulkManagerId('')
                    }}
                  >
                    Cancel
                  </button>
                  <button 
                    className={`px-4 py-2 rounded-lg ${
                      bulkManagerId 
                        ? 'bg-blue-600 text-white hover:bg-blue-700' 
                        : 'bg-gray-300 text-gray-600 cursor-not-allowed'
                    }`}
                    disabled={!bulkManagerId}
                    onClick={() => setBulkUploadStep(2)}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}

            {/* Step 2: Upload Excel */}
            {bulkUploadStep === 2 && (
              <div className="space-y-4">
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <h3 className="font-medium text-blue-900 mb-2">Step 2: Upload Excel File</h3>
                  <p className="text-sm text-blue-700 mb-3">
                    Upload an Excel file with the following columns: <strong>first name, last name, email, phone, id, password</strong>
                  </p>
                  <div className="text-xs text-blue-600 space-y-1">
                    <p>• Column names are case-insensitive</p>
                    <p>• Phone numbers should be 10 digits</p>
                    <p>• Email addresses will be validated</p>
                    <p>• ID and password are optional (for web access)</p>
                  </div>
                </div>
                <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    onChange={handleFileUpload}
                    className="hidden"
                    id="bulk-upload-file"
                  />
                  <label 
                    htmlFor="bulk-upload-file" 
                    className="cursor-pointer flex flex-col items-center"
                  >
                    <svg className="w-12 h-12 text-gray-400 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                    </svg>
                    <span className="text-sm font-medium text-gray-700">Click to upload Excel file</span>
                    <span className="text-xs text-gray-500 mt-1">or drag and drop</span>
                  </label>
                </div>
                <div className="flex justify-between pt-4">
                  <button 
                    className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
                    onClick={() => setBulkUploadStep(1)}
                  >
                    Back
                  </button>
                </div>
              </div>
            )}

            {/* Step 3: Review Data */}
            {bulkUploadStep === 3 && (
              <div className="space-y-4">
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <h3 className="font-medium text-blue-900 mb-2">Step 3: Review & Send Invites</h3>
                  <p className="text-sm text-blue-700">
                    Review the uploaded data and click "Send Invites" to send invitation emails.
                  </p>
                </div>
                <div className="border rounded-lg overflow-hidden">
                  <div className="overflow-x-auto max-h-96">
                    <table className="w-full">
                      <thead className="bg-gray-50 sticky top-0">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">First Name</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Last Name</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Email</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Phone</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">ID</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Password</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {bulkData.map((item, index) => (
                          <tr key={item.id} className={!item.valid ? 'bg-red-50' : ''}>
                            <td className="px-4 py-3 text-sm">{item.first_name}</td>
                            <td className="px-4 py-3 text-sm">{item.last_name}</td>
                            <td className="px-4 py-3 text-sm">{item.email}</td>
                            <td className="px-4 py-3 text-sm">{item.phone || '-'}</td>
                            <td className="px-4 py-3 text-sm">{item.web_user_id || '-'}</td>
                            <td className="px-4 py-3 text-sm">{item.web_password ? '••••••' : '-'}</td>
                            <td className="px-4 py-3 text-sm">
                              {item.valid ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                                  Valid
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                                  {item.error}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="flex items-center justify-between text-sm text-gray-600 bg-gray-50 rounded-lg p-3">
                  <span>Total: {bulkData.length} | Valid: {bulkData.filter(i => i.valid).length} | Invalid: {bulkData.filter(i => !i.valid).length}</span>
                </div>
                <div className="flex justify-between pt-4">
                  <button 
                    className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300"
                    onClick={() => {
                      setBulkUploadStep(2)
                      setBulkData([])
                    }}
                  >
                    Back
                  </button>
                  <button 
                    className={`px-4 py-2 rounded-lg ${
                      isSendingBulkInvites || bulkData.filter(i => i.valid).length === 0
                        ? 'bg-gray-300 text-gray-600 cursor-not-allowed' 
                        : 'bg-green-600 text-white hover:bg-green-700'
                    }`}
                    disabled={isSendingBulkInvites || bulkData.filter(i => i.valid).length === 0}
                    onClick={handleSendBulkInvites}
                  >
                    {isSendingBulkInvites ? 'Sending...' : `Send ${bulkData.filter(i => i.valid).length} Invites`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {editingItem && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-20">
          <div className="bg-white rounded-lg w-full max-w-md p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="font-semibold">
                Edit {editingItem.type === 'manager' ? 'Manager' : editingItem.type === 'employee' ? 'Employee' : 'Non-team Member'}
              </div>
              <button className="text-sm" onClick={() => {
                setEditingItem(null)
                setEditWebIdError('')
              }}>Close</button>
            </div>
            <form onSubmit={async (e) => {
              e.preventDefault()

              // Check for duplicate web_user_id before submitting
              if (editWebIdError) {
                showToast && showToast('Please fix the ID error before submitting.', 'error')
                return
              }

              try {
                const formData = new FormData(e.target)
                const payload = {}
                if (formData.get('first_name')) payload.first_name = formData.get('first_name')
                if (formData.get('last_name') !== null) payload.last_name = formData.get('last_name') || null
                
                // Validate phone number if provided
                const phoneValue = formData.get('phone')
                if (phoneValue && phoneValue.trim()) {
                  const sanitizedPhone = sanitizePhoneForValidation(phoneValue)
                  if (!PHONE_REGEX.test(sanitizedPhone)) {
                    showToast && showToast('Phone number must be 10 digits.', 'error')
                    return
                  }
                  payload.phone = sanitizedPhone
                } else {
                  payload.phone = null
                }

                // Handle web credentials
                if (formData.get('web_user_id') && formData.get('web_user_id').trim()) {
                  payload.web_user_id = formData.get('web_user_id').trim()
                } else {
                  payload.web_user_id = null
                }
                
                if (formData.get('web_password') && formData.get('web_password').trim()) {
                  payload.web_password = formData.get('web_password').trim()
                } else {
                  payload.web_password = null
                }
                
                if (editingItem.type === 'invited') {
                  if (formData.get('email') !== null) payload.email = formData.get('email')
                  if (formData.get('manager_id') !== null) payload.manager_id = formData.get('manager_id') || null
                  
                  await updateInvitedUser(editingItem.data.id, payload, token)
                  showToast && showToast('Updated successfully', 'success')
                } else {
                  if (formData.get('email') !== null) payload.email = formData.get('email') || null
                  if (formData.get('manager_id') !== null) payload.manager_id = formData.get('manager_id') || null
                  
                  await updateUser(editingItem.data.id, payload, token)
                  showToast && showToast('Updated successfully', 'success')
                }
                setEditingItem(null)
                // Reload data to ensure consistency
                const data = await fetchAdminOverview(token)
                setColumns(data.data || [])
                setInvited(data.invited || [])
              } catch (err) {
                const errorMessage = err?.message || err?.error || (typeof err === 'string' ? err : 'Failed to update user')
                showToast && showToast(errorMessage, 'error')
              }
            }} className="space-y-3">
              <div>
                <label className="block text-sm mb-1">First name</label>
                <input name="first_name" className="w-full border rounded px-2 py-1" defaultValue={editingItem.data.first_name || ''} />
              </div>
              <div>
                <label className="block text-sm mb-1">Last name</label>
                <input name="last_name" className="w-full border rounded px-2 py-1" defaultValue={editingItem.data.last_name || ''} />
              </div>
              <div>
                <label className="block text-sm mb-1">Email</label>
                <input name="email" type="email" className="w-full border rounded px-2 py-1" defaultValue={editingItem.data.email || ''} />
              </div>
              <div>
                <label className="block text-sm mb-1">Phone</label>
                <input name="phone" className="w-full border rounded px-2 py-1" defaultValue={editingItem.data.phone || ''} />
              </div>
              <div>
                <label className="block text-sm mb-1">ID</label>
                <input 
                  name="web_user_id" 
                  type="text"
                  placeholder="Username for web access"
                  className={`w-full border rounded px-2 py-1 ${editWebIdError ? 'border-red-500' : ''}`}
                  defaultValue={editingItem.data.web_user_id || ''}
                  onChange={e => {
                    const value = e.target.value
                    const excludeType = editingItem.type === 'invited' ? 'invited' : 'user'
                    checkWebUserId(value, editingItem.data.id, excludeType, setEditWebIdError)
                  }}
                />
                {editWebIdError && (
                  <div className="text-red-600 text-xs mt-1">{editWebIdError}</div>
                )}
              </div>
              <div>
                <label className="block text-sm mb-1">Password</label>
                <input 
                  name="web_password" 
                  type="password"
                  placeholder="Leave blank to keep current"
                  className="w-full border rounded px-2 py-1" 
                  defaultValue={editingItem.data.web_password || ''} 
                />
              </div>
              {(editingItem.type === 'employee' || editingItem.type === 'manager' || (editingItem.type === 'invited' && editingItem.data.manager_id)) && (
                <div>
                  <label className="block text-sm mb-1">Manager</label>
                  <select name="manager_id" className="w-full border rounded px-2 py-1" defaultValue={editingItem.data.manager_id || ''}>
                    <option value="">— None —</option>
                    {columns
                      .filter(({ manager }) => manager.id !== editingItem.data.id)
                      .map(({ manager }) => (
                        <option key={manager.id} value={manager.id}>{manager.first_name || manager.username || 'Manager'}</option>
                      ))}
                  </select>
                </div>
              )}
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" className="px-3 py-2" onClick={() => setEditingItem(null)}>Cancel</button>
                {editingItem.type === 'invited' && (
                  <button 
                    type="button" 
                    className="px-3 py-2 bg-red-600 text-white rounded hover:bg-red-700"
                    disabled={editWebIdError}
                    title={editWebIdError ? 'Please fix the ID error first' : ''}
                    onClick={async () => {
                      if (!window.confirm(`Are you sure you want to delete ${editingItem.data.first_name} ${editingItem.data.last_name || ''}?`)) {
                        return
                      }
                      try {
                        await deleteInvitedUser(editingItem.data.id, token)
                        setEditingItem(null)
                        const data = await fetchAdminOverview(token)
                        setInvited(data.invited || [])
                        showToast && showToast('Deleted successfully', 'success')
                      } catch (err) {
                        const errorMessage = err?.message || err?.error || (typeof err === 'string' ? err : 'Failed to delete user')
                        showToast && showToast(errorMessage, 'error')
                      }
                    }}
                  >
                    Delete
                  </button>
                )}
                <button 
                  type="submit" 
                  disabled={editWebIdError}
                  className={`px-3 py-2 rounded ${editWebIdError ? 'bg-gray-300 text-gray-600 cursor-not-allowed' : 'bg-blue-600 text-white hover:bg-blue-700'}`}
                  title={editWebIdError ? 'Please fix the ID error first' : ''}
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}


