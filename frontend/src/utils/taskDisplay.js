export const PRIORITY_STYLE_MAP = {
  high: {
    card: 'bg-red-50 border-red-200',
    hover: 'hover:bg-red-100 hover:border-red-300 hover:shadow-sm',
    indicator: 'bg-red-200 text-red-800',
    badge: 'bg-red-100 text-red-800'
  },
  medium: {
    card: 'bg-yellow-50 border-yellow-200',
    hover: 'hover:bg-yellow-100 hover:border-yellow-300 hover:shadow-sm',
    indicator: 'bg-yellow-200 text-yellow-800',
    badge: 'bg-yellow-100 text-yellow-800'
  },
  low: {
    card: 'bg-green-50 border-green-200',
    hover: 'hover:bg-green-100 hover:border-green-300 hover:shadow-sm',
    indicator: 'bg-green-200 text-green-800',
    badge: 'bg-green-100 text-green-800'
  },
  none: {
    card: 'bg-gray-50 border-gray-200',
    hover: 'hover:bg-blue-50 hover:border-blue-300 hover:shadow-sm',
    indicator: 'bg-blue-100 text-blue-700',
    badge: 'bg-gray-100 text-gray-600'
  }
}

export const getPriorityKey = (value) => {
  if (!value && value !== 0) return 'none'
  const normalized = String(value).toLowerCase()
  if (normalized === 'high' || normalized === 'medium' || normalized === 'low') {
    return normalized
  }
  return 'none'
}

export const getPriorityStyle = (value) => {
  const key = getPriorityKey(value)
  return {
    key,
    style: PRIORITY_STYLE_MAP[key]
  }
}

