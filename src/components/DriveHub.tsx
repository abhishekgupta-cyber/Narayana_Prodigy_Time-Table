import React, { useState } from 'react';
import {
  FolderKanban,
  ExternalLink,
  Pencil,
  Plus,
  Trash2,
  Check,
  X,
} from 'lucide-react';
import { GlassCard } from './GlassCard';
import { BatchFolder, CircularNotice, UserProfile } from '../types';

interface DriveHubProps {
  batchFolders: BatchFolder[];
  notices: CircularNotice[];
  currentUser: UserProfile;
  onUpdateFolderUrl?: (folderId: string, newUrl: string) => void | Promise<void>;
  onUpdateFolderDetails?: (folderId: string, updates: Partial<BatchFolder>) => void | Promise<void>;
  onAddFolder?: (newFolder: BatchFolder) => void | Promise<void>;
  onDeleteFolder?: (folderId: string) => void | Promise<void>;
}

export const DriveHub: React.FC<DriveHubProps> = ({
  batchFolders,
  currentUser,
  onUpdateFolderUrl,
  onUpdateFolderDetails,
  onAddFolder,
  onDeleteFolder,
}) => {
  const isAdmin = currentUser.role === 'admin';

  const [editingFolder, setEditingFolder] = useState<BatchFolder | null>(null);
  const [isAddMode, setIsAddMode] = useState<boolean>(false);
  const [editBatchName, setEditBatchName] = useState<string>('');
  const [editCategory, setEditCategory] = useState<string>('FOUNDATION');
  const [editDescription, setEditDescription] = useState<string>('');
  const [editDriveUrl, setEditDriveUrl] = useState<string>('');
  const [successToast, setSuccessToast] = useState<string>('');
  const [errorToast, setErrorToast] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleStartEdit = (folder: BatchFolder) => {
    if (!isAdmin) return;
    setEditingFolder(folder);
    setIsAddMode(false);
    setEditBatchName(folder.batchName);
    setEditCategory(folder.category);
    setEditDescription(folder.description);
    setEditDriveUrl(folder.driveUrl);
  };

  const handleStartAdd = () => {
    if (!isAdmin) return;
    setEditingFolder(null);
    setIsAddMode(true);
    setEditBatchName('');
    setEditCategory('FOUNDATION');
    setEditDescription('');
    setEditDriveUrl('https://drive.google.com/drive/folders/');
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editBatchName.trim()) return;
    setErrorToast('');

    try {
      if (isAddMode && onAddFolder) {
        const newFolder: BatchFolder = {
          id: `batch-${Date.now()}`,
          batchName: editBatchName.trim(),
          category: editCategory.toUpperCase() || 'BATCH',
          description:
            editDescription.trim() || 'Batch materials, DPP solutions and whiteboard notes.',
          driveUrl: editDriveUrl.trim(),
          iconType: 'srg',
          iconColor: '#0072BC',
          chipColor: 'bg-sky-500/15 text-sky-400 border border-sky-500/30',
          lastUpdated: new Date().toISOString().slice(0, 10),
          resourceTypes: ['Whiteboard Notes', 'DPP Solutions', 'PYQs'],
        };
        await onAddFolder(newFolder);
        setSuccessToast(`Drive folder "${newFolder.batchName}" saved.`);
      } else if (editingFolder) {
        if (onUpdateFolderDetails) {
          await onUpdateFolderDetails(editingFolder.id, {
            batchName: editBatchName.trim(),
            category: editCategory.toUpperCase() || editingFolder.category,
            description: editDescription.trim(),
            driveUrl: editDriveUrl.trim(),
          });
        } else if (onUpdateFolderUrl) {
          await onUpdateFolderUrl(editingFolder.id, editDriveUrl.trim());
        }
        setSuccessToast(`Drive repository "${editBatchName.trim()}" updated.`);
      }
      setEditingFolder(null);
      setIsAddMode(false);
      setTimeout(() => setSuccessToast(''), 3500);
    } catch (err: any) {
      setErrorToast(err?.message || 'Failed to save Drive folder.');
    }
  };

  const handleConfirmDelete = async (id: string, name: string) => {
    if (!isAdmin || !onDeleteFolder) return;
    try {
      await onDeleteFolder(id);
      setSuccessToast(`Removed Drive repository "${name}".`);
      setTimeout(() => setSuccessToast(''), 3500);
    } catch (err: any) {
      setErrorToast(err?.message || 'Failed to delete Drive repository.');
    } finally {
      setConfirmDeleteId(null);
    }
  };

  const renderBatchSVGIcon = (type: BatchFolder['iconType'], color: string) => {
    switch (type) {
      case 'roots':
        return (
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color || '#0072BC'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 20h10" />
            <path d="M12 20v-8" />
            <path d="M12 12a5 5 0 0 1 5-5c0 5-5 5-5 5Z" />
            <path d="M12 12a5 5 0 0 0-5-5c0 5 5 5 5 5Z" />
          </svg>
        );
      case 'horizon':
        return (
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color || '#0072BC'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2v4" />
            <path d="m4.93 10.93 2.83-2.83" />
            <path d="M2 18h20" />
            <path d="M20 18a8 8 0 1 0-16 0" />
          </svg>
        );
      case 'foundation':
        return (
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color || '#0072BC'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="2" y1="20" x2="22" y2="20" />
            <line x1="4" y1="4" x2="20" y2="4" />
            <path d="M6 4v16M10 4v16M14 4v16M18 4v16" />
          </svg>
        );
      case 'target':
        return (
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color || '#0072BC'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <circle cx="12" cy="12" r="6" />
            <circle cx="12" cy="12" r="2" />
          </svg>
        );
      default:
        return (
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={color || '#0072BC'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(30 12 12)" />
            <ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-30 12 12)" />
          </svg>
        );
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-grotesk font-extrabold text-xl text-slate-900 dark:text-white tracking-wide uppercase">
            Batch Drive Links &amp; Resource Hub
          </h2>
          <p className="font-inter text-slate-600 dark:text-slate-400 text-xs mt-1">
            {isAdmin
              ? 'Manage Google Drive folder links per batch (saved in Postgres)'
              : 'Read-only Google Drive folder links for your scheduled batches'}
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={handleStartAdd}
            className="px-4 py-2 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] text-white font-manrope font-bold text-xs uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={15} />
            <span>Add Batch Drive Link</span>
          </button>
        )}
      </div>

      {successToast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-inter text-xs flex items-center gap-2">
          <Check size={16} className="flex-shrink-0" />
          <span>{successToast}</span>
        </div>
      )}

      {errorToast && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 font-inter text-xs">
          {errorToast}
        </div>
      )}

      {batchFolders.length === 0 ? (
        <GlassCard className="p-10 text-center space-y-2" hover={false}>
          <FolderKanban size={32} className="mx-auto text-slate-400" />
          <h3 className="font-grotesk font-bold text-sm text-slate-900 dark:text-white">
            No Batch Drive Folders Configured Yet
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {isAdmin
              ? 'Click "Add Batch Drive Link" above or upload an Excel timetable to auto-register batches.'
              : 'Drive links for your batches will appear here once configured by the coordinator.'}
          </p>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {batchFolders.map(folder => (
            <GlassCard key={folder.id} className="p-5 flex flex-col justify-between min-h-[210px]">
              <div className="space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    {renderBatchSVGIcon(folder.iconType, folder.iconColor)}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-full font-manrope font-bold text-[10px] uppercase bg-sky-50 dark:bg-sky-500/15 text-[#0072BC] dark:text-sky-300 border border-sky-200 dark:border-sky-500/30">
                      {folder.category}
                    </span>

                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(folder)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#0072BC] dark:text-slate-400 dark:hover:text-sky-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                          title="Edit Drive repository link"
                        >
                          <Pencil size={14} />
                        </button>
                        {onDeleteFolder &&
                          (confirmDeleteId === folder.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleConfirmDelete(folder.id, folder.batchName)}
                                className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-bold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(folder.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition cursor-pointer"
                              title="Delete Drive Link"
                            >
                              <Trash2 size={14} />
                            </button>
                          ))}
                      </>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="font-grotesk font-extrabold text-base text-slate-900 dark:text-white">
                    {folder.batchName}
                  </h3>
                  <p className="font-inter text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    {folder.description || 'Batch syllabus, whiteboard PDFs, and DPP materials.'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(folder.resourceTypes || []).map((rt, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] text-slate-600 dark:text-slate-300 font-mono"
                    >
                      {rt}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-3.5 border-t border-slate-200 dark:border-slate-800 mt-4 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="truncate max-w-[220px] text-slate-500 dark:text-slate-400">
                    {folder.driveUrl || 'No Drive URL set yet'}
                  </span>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleStartEdit(folder)}
                      className="text-[#0072BC] dark:text-sky-400 hover:underline text-[10px] font-manrope font-bold cursor-pointer"
                    >
                      Edit Link
                    </button>
                  )}
                </div>

                {folder.driveUrl ? (
                  <a
                    href={folder.driveUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full py-2.5 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] text-white font-manrope font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition"
                  >
                    <span>Open Google Drive</span>
                    <ExternalLink size={13} />
                  </a>
                ) : (
                  <div className="w-full py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-center font-manrope font-semibold text-xs">
                    Drive Link Not Set Yet
                  </div>
                )}
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      {/* Admin-only Add/Edit Modal */}
      {isAdmin && (editingFolder || isAddMode) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <GlassCard className="max-w-md w-full p-6 space-y-5" hover={false}>
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-[#0072BC]/10 text-[#0072BC] dark:text-sky-400">
                  <FolderKanban size={18} />
                </div>
                <div>
                  <h3 className="font-grotesk font-bold text-base text-slate-900 dark:text-white">
                    {isAddMode ? 'Add Batch Drive Folder' : 'Edit Batch Drive Folder'}
                  </h3>
                  <p className="font-inter text-[11px] text-slate-500 dark:text-slate-400">
                    Drive link belongs to the batch
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingFolder(null);
                  setIsAddMode(false);
                }}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="space-y-3.5">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-manrope font-bold text-xs uppercase tracking-wider mb-1">
                  Batch Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. NSEA_WORKSHOP"
                  value={editBatchName}
                  onChange={e => setEditBatchName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-grotesk font-semibold text-xs focus:outline-none focus:border-[#0072BC]"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-manrope font-bold text-xs uppercase tracking-wider mb-1">
                  Category Track
                </label>
                <input
                  type="text"
                  placeholder="e.g. FOUNDATION, OLYMPIAD"
                  value={editCategory}
                  onChange={e => setEditCategory(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:border-[#0072BC]"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-manrope font-bold text-xs uppercase tracking-wider mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  placeholder="Description of syllabus, lecture notes & resources..."
                  value={editDescription}
                  onChange={e => setEditDescription(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-inter text-xs focus:outline-none focus:border-[#0072BC] resize-none"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-manrope font-bold text-xs uppercase tracking-wider mb-1">
                  Google Drive URL *
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://drive.google.com/..."
                  value={editDriveUrl}
                  onChange={e => setEditDriveUrl(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:border-[#0072BC]"
                />
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setEditingFolder(null);
                    setIsAddMode(false);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-manrope font-bold text-xs uppercase cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-[#0072BC] hover:bg-[#005fa3] text-white font-manrope font-bold text-xs uppercase cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Check size={14} />
                  <span>{isAddMode ? 'Create Folder' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          </GlassCard>
        </div>
      )}
    </div>
  );
};
