import React from 'react'
import { Pin, Trash2, Plus } from 'lucide-react'

export function NotesView({ notes, onNoteClick, onDeleteNote, onTogglePin, onCreateNote, canCreate, readOnly }) {
  const handleDeleteNote = (e, noteId) => {
    e.stopPropagation()
    if (window.confirm('Are you sure you want to delete this note?')) {
      onDeleteNote(noteId)
    }
  }

  const handleTogglePin = (e, noteId) => {
    e.stopPropagation()
    onTogglePin(noteId)
  }

  if (!notes || notes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-6">
        <div className="text-center">
          <svg className="mx-auto h-12 w-12 text-gray-400 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          <h3 className="text-lg font-medium text-gray-900 mb-2">No notes yet</h3>
          <p className="text-gray-500 mb-4">Get started by creating your first note</p>
          {canCreate && (
            <button className="btn btn-primary" onClick={onCreateNote}>
              <Plus size={16} />
              Create First Note
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-semibold text-gray-900">Notes</h2>
        {canCreate && (
          <button className="btn btn-primary" onClick={onCreateNote}>
            <Plus size={16} />
            Create Note
          </button>
        )}
      </div>
      
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {notes.map(note => (
          <div
            key={note.id}
            className={`card p-4 transition-all duration-200 ${
              !readOnly ? 'cursor-pointer hover:shadow-md hover:scale-105' : 'cursor-default'
            } ${
              note.is_pinned ? 'border-l-4 border-l-orange-500 bg-orange-50' : ''
            }`}
            onClick={() => !readOnly && onNoteClick(note)}
          >
            <div className="flex items-start justify-between mb-3">
              <h3 className="font-semibold text-gray-900 text-lg leading-tight flex-1 pr-2">
                {note.title}
              </h3>
              <div className="flex gap-1">
                {!readOnly && (
                  <>
                    <button
                      className={`p-1 rounded hover:bg-gray-100 transition-colors ${
                        note.is_pinned ? 'text-orange-500' : 'text-gray-400'
                      }`}
                      onClick={(e) => handleTogglePin(e, note.id)}
                      title={note.is_pinned ? 'Unpin note' : 'Pin note'}
                    >
                      <Pin size={16} />
                    </button>
                    <button
                      className="p-1 rounded hover:bg-red-100 text-gray-400 hover:text-red-600 transition-colors"
                      onClick={(e) => handleDeleteNote(e, note.id)}
                      title="Delete note"
                    >
                      <Trash2 size={16} />
                    </button>
                  </>
                )}
                {readOnly && note.is_pinned && (
                  <span className={`p-1 text-orange-500`} title="Pinned note">
                    <Pin size={16} />
                  </span>
                )}
              </div>
            </div>
            
            <div className="text-gray-600 text-sm leading-relaxed mb-3 whitespace-pre-wrap">
              {note.description}
            </div>
            
            <div className="flex items-center justify-between text-xs text-gray-500">
              <span>{new Date(note.created_at).toLocaleDateString()}</span>
              {note.is_pinned && (
                <span className="flex items-center gap-1 text-orange-500">
                  <Pin size={12} />
                  Pinned
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}