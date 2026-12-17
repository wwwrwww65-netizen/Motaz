import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  List,
  Columns3,
  Calendar as CalendarIcon,
  Paperclip,
  Bell,
  CheckCircle2,
  MessageSquare,
  Trash2,
  Download,
  ChevronLeft,
  ChevronRight,
  Search,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import {
  createFactoryDoc,
  updateFactoryDoc,
  removeFactoryDoc,
  createNotification,
  makeId,
} from '../../services/erpService';
import { buildTasksReport } from '../../services/pdfReportsService';
import { ExportPdfButton } from '../../components/printing/ExportPdfButton';
import {
  requestBrowserNotificationPermission,
  sendLocalBrowserNotification,
} from '../../hooks/usePWAInstall';
import type { TaskRecord, TaskComment } from '../../types/erp';
import {
  PageHeader,
  Surface,
  MetricTile,
  Button,
  StatusLabel,
  Modal,
  Field,
  inputClass,
  EmptyState,
  SkeletonRows,
} from '../../components/ui/DesignSystem';

const KANBAN_COLUMNS: { id: TaskRecord['status']; ar: string; en: string }[] = [
  { id: 'new', ar: 'جديدة', en: 'New' },
  { id: 'in_progress', ar: 'قيد التنفيذ', en: 'In Progress' },
  { id: 'waiting', ar: 'بانتظار إجراء', en: 'Waiting' },
  { id: 'completed', ar: 'مكتملة', en: 'Completed' },
];

function readFileAsCappedDataUrl(file: File, maxBytes = 240000): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > maxBytes) {
      reject(new Error(`File exceeds ${Math.round(maxBytes / 1024)}KB limit`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export const TasksPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const isAr = i18n.language === 'ar';
  const { activeFactory, data, loadingWorkspace, refreshWorkspace, user } = useWorkspace();
  const showToast = useAppStore((s) => s.showToast);

  const [viewMode, setViewMode] = useState<'list' | 'kanban' | 'calendar'>('list');
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    setCreateOpen(true);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);
  const [selectedTask, setSelectedTask] = useState<TaskRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [calCursor, setCalCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedCalDate, setSelectedCalDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10),
  );

  const [form, setForm] = useState({
    title: '',
    description: '',
    priority: 'medium' as TaskRecord['priority'],
    status: 'new' as TaskRecord['status'],
    startDate: new Date().toISOString().slice(0, 10),
    dueDate: new Date().toISOString().slice(0, 10),
    reminderAt: '',
    recurrence: 'once',
    assignedToName: '',
    department: '',
    relatedType: '',
    relatedLabel: '',
    attachmentName: '',
    attachmentType: '',
    attachmentDataUrl: '',
    alsoSaveToDocs: true,
  });

  const [commentText, setCommentText] = useState('');
  const [completionNote, setCompletionNote] = useState('');

  const filtered = useMemo(() => {
    return data.tasks.filter((tk) => {
      if (priorityFilter !== 'all' && tk.priority !== priorityFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        tk.title.toLowerCase().includes(q) ||
        (tk.description || '').toLowerCase().includes(q) ||
        (tk.assignedToName || '').toLowerCase().includes(q) ||
        (tk.relatedLabel || '').toLowerCase().includes(q)
      );
    });
  }, [data.tasks, priorityFilter, search]);

  const metrics = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const open = data.tasks.filter((tk) => !['completed', 'cancelled'].includes(tk.status)).length;
    const overdue = data.tasks.filter(
      (tk) => !['completed', 'cancelled'].includes(tk.status) && tk.dueDate && tk.dueDate < today,
    ).length;
    const withReminders = data.tasks.filter((tk) => Boolean(tk.reminderAt)).length;
    const completed = data.tasks.filter((tk) => tk.status === 'completed').length;
    return { open, overdue, withReminders, completed };
  }, [data.tasks]);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readFileAsCappedDataUrl(file, 240000);
      setForm((prev) => ({
        ...prev,
        attachmentName: file.name.slice(0, 160),
        attachmentType: (file.type || 'application/octet-stream').slice(0, 80),
        attachmentDataUrl: dataUrl.slice(0, 345000),
      }));
      showToast(isAr ? `تم إرفاق الملف: ${file.name}` : `Attached: ${file.name}`, 'info');
    } catch {
      showToast(
        isAr ? 'الحد الأقصى لحجم مرفق المهمة 240 كيلوبايت' : 'Task attachment max size is 240KB',
        'error',
      );
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory || !form.title.trim()) return;
    setSaving(true);
    try {
      const taskId = await createFactoryDoc(activeFactory.id, 'tasks', {
        title: form.title.trim().slice(0, 200),
        description: form.description.trim().slice(0, 2000),
        priority: form.priority,
        status: form.status,
        startDate: form.startDate,
        dueDate: form.dueDate,
        reminderAt: form.reminderAt,
        recurrence: form.recurrence,
        assignedToName: (form.assignedToName || user?.displayName || '').trim().slice(0, 120),
        department: form.department.trim().slice(0, 100),
        relatedType: form.relatedType,
        relatedLabel: form.relatedLabel.trim().slice(0, 140),
        attachmentName: form.attachmentName,
        attachmentType: form.attachmentType,
        attachmentDataUrl: form.attachmentDataUrl,
        comments: [],
      });

      // Optionally archive attachment into Documents Center too
      if (form.alsoSaveToDocs && form.attachmentName && form.attachmentDataUrl) {
        await createFactoryDoc(
          activeFactory.id,
          'documents',
          {
            fileName: form.attachmentName,
            mimeType: form.attachmentType || 'application/octet-stream',
            sizeBytes: Math.round((form.attachmentDataUrl.length * 3) / 4),
            category: 'task_attachment',
            relatedType: 'task',
            relatedId: taskId,
            relatedLabel: form.title.trim().slice(0, 140),
            visibility: 'internal',
            dataUrl: form.attachmentDataUrl,
            archived: false,
            uploadedByName: user?.displayName || user?.email || 'User',
          },
          undefined,
          true,
        );
      }

      // Schedule in-app + browser reminder notification
      if (form.reminderAt) {
        await createNotification(activeFactory.id, {
          type: 'task_reminder',
          titleAr: `تذكير مهمة: ${form.title.trim()}`,
          titleEn: `Task Reminder: ${form.title.trim()}`,
          bodyAr: `موعد الاستحقاق: ${form.dueDate || '-'} — المسؤول: ${form.assignedToName || '-'}`,
          bodyEn: `Due: ${form.dueDate || '-'} — Assignee: ${form.assignedToName || '-'}`,
          relatedType: 'task',
          relatedId: taskId,
          targetRoute: '/tasks',
          read: false,
          channel: 'push_and_in_app',
          scheduledFor: form.reminderAt,
        });
        const perm = await requestBrowserNotificationPermission();
        if (perm === 'granted') {
          sendLocalBrowserNotification(
            isAr ? 'تم جدولة تذكير المهمة' : 'Task Reminder Scheduled',
            `${form.title.trim()} (${form.reminderAt.replace('T', ' ')})`,
          );
        }
      }

      await refreshWorkspace();
      setCreateOpen(false);
      setForm({
        title: '',
        description: '',
        priority: 'medium',
        status: 'new',
        startDate: new Date().toISOString().slice(0, 10),
        dueDate: new Date().toISOString().slice(0, 10),
        reminderAt: '',
        recurrence: 'once',
        assignedToName: '',
        department: '',
        relatedType: '',
        relatedLabel: '',
        attachmentName: '',
        attachmentType: '',
        attachmentDataUrl: '',
        alsoSaveToDocs: true,
      });
      showToast(isAr ? 'تم إنشاء المهمة بنجاح' : 'Task created successfully', 'success');
    } catch {
      showToast(isAr ? 'فشل حفظ المهمة' : 'Failed to create task', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (task: TaskRecord, status: TaskRecord['status'], note?: string) => {
    if (!activeFactory) return;
    const patch: Record<string, unknown> = { status };
    if (status === 'completed') {
      patch.completedAt = new Date().toISOString().slice(0, 10);
      if (note) patch.completionNote = note.slice(0, 1000);
    }
    try {
      await updateFactoryDoc(activeFactory.id, 'tasks', task.id, patch, {
        ar: `تحديث حالة المهمة "${task.title}" إلى ${status}`,
        en: `Updated task "${task.title}" to ${status}`,
        ref: task.title.slice(0, 40),
      });
      await refreshWorkspace();
      if (selectedTask?.id === task.id) {
        setSelectedTask({ ...task, ...patch } as TaskRecord);
      }
      showToast(isAr ? 'تم تحديث حالة المهمة' : 'Task status updated', 'success');
    } catch {
      showToast(isAr ? 'فشل تحديث المهمة' : 'Failed to update task', 'error');
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory || !selectedTask || !commentText.trim()) return;
    const nextComment: TaskComment = {
      id: makeId('cm'),
      authorName: user?.displayName || user?.email?.split('@')[0] || 'User',
      text: commentText.trim(),
      createdAt: new Date().toISOString().slice(0, 10),
    };
    const nextComments = [...(selectedTask.comments || []), nextComment].slice(-30);
    await updateFactoryDoc(activeFactory.id, 'tasks', selectedTask.id, { comments: nextComments });
    setSelectedTask({ ...selectedTask, comments: nextComments });
    setCommentText('');
    await refreshWorkspace();
  };

  const handleDeleteTask = async (task: TaskRecord) => {
    if (!activeFactory) return;
    try {
      await removeFactoryDoc(activeFactory.id, 'tasks', task.id);
      setSelectedTask(null);
      await refreshWorkspace();
      showToast(isAr ? 'تم حذف المهمة' : 'Task deleted', 'info');
    } catch {
      showToast(isAr ? 'صلاحية الحذف متاحة لمالك المصنع فقط' : 'Only factory owner can delete tasks', 'error');
    }
  };

  // Calendar grid helper
  const calendarDays = useMemo(() => {
    const firstDay = new Date(calCursor.year, calCursor.month, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(calCursor.year, calCursor.month + 1, 0).getDate();
    const cells: { dateStr: string | null; dayNum: number | null; tasks: TaskRecord[] }[] = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ dateStr: null, dayNum: null, tasks: [] });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mStr = String(calCursor.month + 1).padStart(2, '0');
      const dStr = String(d).padStart(2, '0');
      const dateStr = `${calCursor.year}-${mStr}-${dStr}`;
      cells.push({
        dateStr,
        dayNum: d,
        tasks: filtered.filter((tk) => tk.dueDate === dateStr),
      });
    }
    return cells;
  }, [calCursor, filtered]);

  const monthLabel = new Date(calCursor.year, calCursor.month, 1).toLocaleDateString(
    isAr ? 'ar-SA' : 'en-US',
    { month: 'long', year: 'numeric' },
  );

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${activeFactory ? (isAr ? activeFactory.nameAr : activeFactory.nameEn) : ''} / ${t('nav.tasks')}`}
        title={isAr ? 'المهام والتذكيرات والتقويم التشغيلي' : 'Tasks, Reminders & Operational Calendar'}
        description={
          isAr
            ? 'إدارة مهام الاستيراد والتخليص والمتابعة مع المرفقات، التذكيرات المجدولة، لوحة Kanban، والتقويم الشهري.'
            : 'Track procurement and logistics tasks with file attachments, scheduled reminders, Kanban workflow, and monthly calendar.'
        }
        actions={
          <>
            <ExportPdfButton
              buildReport={() =>
                buildTasksReport({ factory: activeFactory, data, isAr })
              }
            />
            <Button size="sm" icon={<Plus className="w-4 h-4" />} onClick={() => setCreateOpen(true)}>
              {isAr ? 'مهمة جديدة بمرفق' : 'New Task'}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricTile label={isAr ? 'مهام نشطة مفتوحة' : 'Open Tasks'} value={metrics.open} accent="blue" />
        <MetricTile label={isAr ? 'مهام متأخرة' : 'Overdue Tasks'} value={metrics.overdue} accent={metrics.overdue > 0 ? 'red' : 'navy'} />
        <MetricTile label={isAr ? 'تذكيرات مجدولة' : 'Scheduled Reminders'} value={metrics.withReminders} accent="amber" />
        <MetricTile label={isAr ? 'مهام منجزة' : 'Completed Tasks'} value={metrics.completed} accent="teal" />
      </div>

      {/* View Switcher & Filters */}
      <Surface>
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="grid grid-cols-3 sm:flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl w-full sm:w-fit">
            {(
              [
                { id: 'list', icon: List, ar: 'قائمة', en: 'List' },
                { id: 'kanban', icon: Columns3, ar: 'كانبان', en: 'Kanban' },
                { id: 'calendar', icon: CalendarIcon, ar: 'التقويم', en: 'Calendar' },
              ] as const
            ).map((v) => {
              const Icon = v.icon;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setViewMode(v.id)}
                  className={`px-3 min-h-[40px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    viewMode === v.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{isAr ? v.ar : v.en}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 md:justify-end">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isAr ? 'بحث في المهام...' : 'Search tasks...'}
                className={`${inputClass} ps-9`}
              />
            </div>
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className={`${inputClass} w-full sm:w-auto`}
            >
              <option value="all">{isAr ? 'كل الأولويات' : 'All Priorities'}</option>
              <option value="urgent">{t('status.urgent')}</option>
              <option value="high">{t('status.high')}</option>
              <option value="medium">{t('status.medium')}</option>
              <option value="low">{t('status.low')}</option>
            </select>
          </div>
        </div>
      </Surface>

      {/* Views */}
      {loadingWorkspace ? (
        <Surface><SkeletonRows rows={5} /></Surface>
      ) : viewMode === 'list' ? (
        <Surface padding={false}>
          {filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title={isAr ? 'لا توجد مهام حالياً' : 'No tasks found'}
                action={<Button size="sm" onClick={() => setCreateOpen(true)}>{isAr ? 'إنشاء أول مهمة' : 'Create First Task'}</Button>}
              />
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((tk) => (
                <div
                  key={tk.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleStatusChange(tk, tk.status === 'completed' ? 'in_progress' : 'completed')
                        }
                        className="w-10 h-10 -ms-2 -my-1.5 flex items-center justify-center rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                        title={isAr ? 'تبديل الإنجاز' : 'Toggle Complete'}
                      >
                        <CheckCircle2
                          className={`w-5 h-5 ${tk.status === 'completed' ? 'text-emerald-600' : ''}`}
                        />
                      </button>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTask(tk);
                              setCompletionNote(tk.completionNote || '');
                            }}
                            className={`text-sm font-bold text-start hover:text-blue-600 cursor-pointer ${
                              tk.status === 'completed'
                                ? 'line-through text-slate-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {tk.title}
                          </button>
                          <StatusLabel status={tk.priority} />
                          <StatusLabel status={tk.status} />
                        </div>
                        <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                          {tk.dueDate && <span className="font-mono">{isAr ? 'الاستحقاق:' : 'Due:'} {tk.dueDate}</span>}
                          {tk.assignedToName && <span>{tk.assignedToName}</span>}
                          {tk.relatedLabel && <span className="font-mono text-blue-600 dark:text-blue-400">{tk.relatedLabel}</span>}
                          {tk.reminderAt && (
                            <span className="inline-flex items-center gap-1 text-amber-600">
                              <Bell className="w-3 h-3" /> {tk.reminderAt.replace('T', ' ')}
                            </span>
                          )}
                          {tk.attachmentName && (
                            <span className="inline-flex items-center gap-1 text-teal-600">
                              <Paperclip className="w-3 h-3" /> {tk.attachmentName}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full sm:w-auto"
                      onClick={() => {
                        setSelectedTask(tk);
                        setCompletionNote(tk.completionNote || '');
                      }}
                    >
                      {isAr ? 'التفاصيل' : 'Open'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Surface>
      ) : viewMode === 'kanban' ? (
        <div className="flex overflow-x-auto snap-x snap-mandatory gap-3 pb-2 -mx-1 px-1 no-scrollbar md:mx-0 md:px-0 md:pb-0 md:grid md:grid-cols-2 xl:grid-cols-4 md:gap-4">
          {KANBAN_COLUMNS.map((col) => {
            const colTasks = filtered.filter((tk) =>
              col.id === 'new' ? tk.status === 'new' || tk.status === 'not_started' : tk.status === col.id,
            );
            return (
              <Surface
                key={col.id}
                className="flex flex-col gap-3 min-h-[320px] min-w-[275px] w-[82vw] max-w-[320px] shrink-0 snap-center md:w-auto md:min-w-0 md:max-w-none"
              >
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    {isAr ? col.ar : col.en}
                  </span>
                  <span className="font-mono text-xs text-slate-500">{colTasks.length}</span>
                </div>
                <div className="space-y-2.5 flex-1">
                  {colTasks.map((tk) => (
                    <div
                      key={tk.id}
                      onClick={() => {
                        setSelectedTask(tk);
                        setCompletionNote(tk.completionNote || '');
                      }}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 hover:border-blue-500 cursor-pointer space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <StatusLabel status={tk.priority} />
                        <span className="text-[11px] font-mono text-slate-500">{tk.dueDate || ''}</span>
                      </div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white leading-relaxed">
                        {tk.title}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="truncate">{tk.assignedToName || '-'}</span>
                        <div className="flex items-center gap-2">
                          {tk.attachmentName && <Paperclip className="w-3 h-3 text-teal-600" />}
                          {(tk.comments?.length || 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5">
                              <MessageSquare className="w-3 h-3" /> {tk.comments?.length}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </Surface>
            );
          })}
        </div>
      ) : (
        <Surface>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{monthLabel}</h3>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                icon={<ChevronLeft className="w-4 h-4" />}
                onClick={() =>
                  setCalCursor((c) =>
                    c.month === 0 ? { year: c.year - 1, month: 11 } : { ...c, month: c.month - 1 },
                  )
                }
              />
              <Button
                variant="outline"
                size="sm"
                icon={<ChevronRight className="w-4 h-4" />}
                onClick={() =>
                  setCalCursor((c) =>
                    c.month === 11 ? { year: c.year + 1, month: 0 } : { ...c, month: c.month + 1 },
                  )
                }
              />
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center text-[11px] sm:text-xs font-semibold text-slate-500 mb-2">
            {(isAr
              ? ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت']
              : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
            ).map((d) => (
              <div key={d} className="py-1 truncate">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {calendarDays.map((cell, idx) => {
              const isSelected = Boolean(cell.dateStr && cell.dateStr === selectedCalDate);
              return (
                <div
                  key={idx}
                  onClick={() => {
                    if (cell.dateStr) setSelectedCalDate(cell.dateStr);
                  }}
                  className={`min-h-[52px] sm:min-h-[86px] p-1 sm:p-1.5 rounded-lg border text-start transition-colors ${
                    cell.dayNum
                      ? isSelected
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 cursor-pointer'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 cursor-pointer hover:border-slate-300 dark:hover:border-slate-700'
                      : 'border-transparent'
                  }`}
                >
                  {cell.dayNum && (
                    <>
                      <div className="flex items-center justify-between sm:block mb-1">
                        <span
                          className={`text-xs font-mono font-semibold ${
                            isSelected ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500'
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        {cell.tasks.length > 0 && (
                          <span className="sm:hidden inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-md bg-blue-600 text-white font-mono text-[10px] font-bold">
                            {cell.tasks.length}
                          </span>
                        )}
                      </div>
                      <div className="hidden sm:block space-y-1">
                        {cell.tasks.slice(0, 3).map((tk) => (
                          <button
                            key={tk.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedTask(tk);
                            }}
                            className="w-full text-start text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-600/10 text-blue-700 dark:text-blue-300 truncate hover:bg-blue-600/20 cursor-pointer"
                          >
                            {tk.title}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* Mobile Selected Day Agenda */}
          <div className="sm:hidden mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                {isAr ? 'مهام يوم' : 'Tasks for'} <span className="font-mono text-blue-600 dark:text-blue-400">{selectedCalDate}</span>
              </span>
              <span className="font-mono text-xs text-slate-500">
                {filtered.filter((tk) => tk.dueDate === selectedCalDate).length}
              </span>
            </div>
            {filtered.filter((tk) => tk.dueDate === selectedCalDate).length === 0 ? (
              <div className="text-xs text-slate-500 py-3 text-center bg-slate-50 dark:bg-slate-900/50 rounded-lg">
                {isAr ? 'لا توجد مهام مجدولة في هذا اليوم' : 'No tasks scheduled for this date'}
              </div>
            ) : (
              <div className="space-y-2">
                {filtered
                  .filter((tk) => tk.dueDate === selectedCalDate)
                  .map((tk) => (
                    <button
                      key={tk.id}
                      type="button"
                      onClick={() => {
                        setSelectedTask(tk);
                        setCompletionNote(tk.completionNote || '');
                      }}
                      className="w-full text-start p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 space-y-1.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">{tk.title}</span>
                        <StatusLabel status={tk.priority} />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>{tk.assignedToName || '-'}</span>
                        <StatusLabel status={tk.status} />
                      </div>
                    </button>
                  ))}
              </div>
            )}
          </div>
        </Surface>
      )}

      {/* Create Task Modal (with File Attachment + Reminder) */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={isAr ? 'إنشاء مهمة جديدة مع مرفق وتذكير' : 'Create Task with Attachment & Reminder'}
        size="lg"
      >
        <form onSubmit={handleCreateTask} className="space-y-4">
          <Field label={isAr ? 'عنوان المهمة' : 'Task Title'} required>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder={isAr ? 'مثال: مراجعة بوليصة الشحن وتجهيز البيان الجمركي...' : 'e.g., Verify Bill of Lading & submit customs declaration...'}
              className={inputClass}
            />
          </Field>

          <Field label={isAr ? 'الوصف والتفاصيل' : 'Description'}>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className={inputClass}
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={isAr ? 'الأولوية' : 'Priority'}>
              <select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value as TaskRecord['priority'] })}
                className={inputClass}
              >
                <option value="low">{t('status.low')}</option>
                <option value="medium">{t('status.medium')}</option>
                <option value="high">{t('status.high')}</option>
                <option value="urgent">{t('status.urgent')}</option>
              </select>
            </Field>
            <Field label={isAr ? 'تاريخ الاستحقاق' : 'Due Date'}>
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={isAr ? 'موعد التذكير والتنبيه' : 'Reminder Date & Time'}>
              <input
                type="datetime-local"
                value={form.reminderAt}
                onChange={(e) => setForm({ ...form, reminderAt: e.target.value })}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={isAr ? 'المسؤول عن التنفيذ' : 'Assignee'}>
              <input
                value={form.assignedToName}
                onChange={(e) => setForm({ ...form, assignedToName: e.target.value })}
                placeholder={user?.displayName || ''}
                className={inputClass}
              />
            </Field>
            <Field label={isAr ? 'التكرار' : 'Recurrence'}>
              <select value={form.recurrence} onChange={(e) => setForm({ ...form, recurrence: e.target.value })} className={inputClass}>
                <option value="once">{isAr ? 'مرة واحدة' : 'One-time'}</option>
                <option value="daily">{isAr ? 'يومي' : 'Daily'}</option>
                <option value="weekly">{isAr ? 'أسبوعي' : 'Weekly'}</option>
                <option value="monthly">{isAr ? 'شهري' : 'Monthly'}</option>
              </select>
            </Field>
            <Field label={isAr ? 'ربط بسجل (شحنة / PO / مورد)' : 'Related Entity Ref'}>
              <input
                value={form.relatedLabel}
                onChange={(e) => setForm({ ...form, relatedLabel: e.target.value })}
                placeholder="SHP-2026-0092 / PO-..."
                className={`${inputClass} font-mono`}
              />
            </Field>
          </div>

          {/* File Attachment Upload */}
          <div className="p-3.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/40 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Paperclip className="w-4 h-4 text-blue-600" />
                {isAr ? 'إرفاق ملف أو صورة أو PDF بالمهمة (حتى 240KB)' : 'Attach Document / Image / PDF (up to 240KB)'}
              </span>
              {form.attachmentName && (
                <span className="text-xs font-mono text-teal-600 truncate max-w-[200px]">
                  {form.attachmentName}
                </span>
              )}
            </div>
            <input
              type="file"
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
              onChange={handleFilePick}
              className="block w-full text-xs text-slate-500 file:me-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-blue-600 file:text-white file:font-semibold file:cursor-pointer"
            />
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={form.alsoSaveToDocs}
                onChange={(e) => setForm({ ...form, alsoSaveToDocs: e.target.checked })}
              />
              {isAr ? 'أرشفة المرفق تلقائياً في مركز المستندات أيضاً' : 'Also archive attachment in Documents Center'}
            </label>
          </div>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => setCreateOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" loading={saving} className="w-full sm:w-auto">{isAr ? 'حفظ المهمة' : 'Create Task'}</Button>
          </div>
        </form>
      </Modal>

      {/* Task Details & Comments Modal */}
      <Modal
        open={Boolean(selectedTask)}
        onClose={() => setSelectedTask(null)}
        title={selectedTask?.title || ''}
        size="lg"
      >
        {selectedTask && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5 flex-1 min-w-[200px]">
                <StatusLabel status={selectedTask.priority} />
                <select
                  value={selectedTask.status}
                  onChange={(e) =>
                    handleStatusChange(selectedTask, e.target.value as TaskRecord['status'], completionNote)
                  }
                  className={`${inputClass} w-auto`}
                >
                  {(['new', 'in_progress', 'waiting', 'paused', 'completed', 'cancelled'] as const).map((st) => (
                    <option key={st} value={st}>{t(`status.${st}`, st)}</option>
                  ))}
                </select>
              </div>
              <Button
                variant="danger"
                size="sm"
                icon={<Trash2 className="w-3.5 h-3.5" />}
                onClick={() => handleDeleteTask(selectedTask)}
              >
                {t('common.delete')}
              </Button>
            </div>

            {selectedTask.description && (
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {selectedTask.description}
              </p>
            )}

            {selectedTask.attachmentName && selectedTask.attachmentDataUrl && (
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-900">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Paperclip className="w-4 h-4 text-teal-600" />
                  <span>{selectedTask.attachmentName}</span>
                </div>
                <a
                  href={selectedTask.attachmentDataUrl}
                  download={selectedTask.attachmentName}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isAr ? 'تنزيل المرفق' : 'Download'}
                </a>
              </div>
            )}

            <Field label={isAr ? 'ملاحظة الإنجاز / الإغلاق' : 'Completion Note'}>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={completionNote}
                  onChange={(e) => setCompletionNote(e.target.value)}
                  placeholder={isAr ? 'أضف ملخص الإنجاز...' : 'Add closing summary...'}
                  className={inputClass}
                />
                <Button
                  size="sm"
                  className="w-full sm:w-auto shrink-0"
                  onClick={() => handleStatusChange(selectedTask, 'completed', completionNote)}
                >
                  {isAr ? 'إكمال المهمة' : 'Complete'}
                </Button>
              </div>
            </Field>

            {/* Comments Thread */}
            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" />
                {isAr ? 'المناقشة والتعليقات' : 'Comments'} ({selectedTask.comments?.length || 0})
              </h4>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {(selectedTask.comments || []).map((c) => (
                  <div key={c.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 text-xs">
                    <div className="flex justify-between font-semibold text-slate-800 dark:text-slate-200 mb-1">
                      <span>{c.authorName}</span>
                      <span className="font-mono text-slate-400">{c.createdAt}</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">{c.text}</p>
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddComment} className="flex flex-col sm:flex-row gap-2">
                <input
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={isAr ? 'أكتب تعليقاً أو تحديثاً...' : 'Write a comment...'}
                  className={inputClass}
                />
                <Button type="submit" size="sm" variant="outline" className="w-full sm:w-auto shrink-0">{isAr ? 'إرسال' : 'Post'}</Button>
              </form>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
