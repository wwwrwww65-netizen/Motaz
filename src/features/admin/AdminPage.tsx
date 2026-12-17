import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Users,
  ShieldCheck,
  History,
  Plus,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Download,
  Search,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import {
  createFactoryDoc,
  updateFactoryDoc,
  exportToCsv,
  formatMoney,
  makeId,
} from '../../services/erpService';
import { buildApprovalsReport } from '../../services/pdfReportsService';
import { ExportPdfButton } from '../../components/printing/ExportPdfButton';
import type { ApprovalRecord, StaffRole } from '../../types/erp';
import {
  PageHeader,
  Surface,
  Button,
  StatusLabel,
  Modal,
  Field,
  inputClass,
  EmptyState,
} from '../../components/ui/DesignSystem';

const STAFF_ROLES: { id: StaffRole; ar: string; en: string }[] = [
  { id: 'factory_owner', ar: 'مالك المصنع', en: 'Factory Owner' },
  { id: 'general_manager', ar: 'المدير العام', en: 'General Manager' },
  { id: 'procurement_manager', ar: 'مدير المشتريات', en: 'Procurement Manager' },
  { id: 'purchasing_officer', ar: 'مسؤول مشتريات', en: 'Purchasing Officer' },
  { id: 'import_manager', ar: 'مدير الاستيراد', en: 'Import Manager' },
  { id: 'shipping_officer', ar: 'مسؤول الشحن', en: 'Shipping Officer' },
  { id: 'customs_officer', ar: 'مسؤول التخليص الجمركي', en: 'Customs Officer' },
  { id: 'accountant', ar: 'محاسب مالي', en: 'Accountant' },
  { id: 'warehouse_manager', ar: 'مدير المستودعات', en: 'Warehouse Manager' },
  { id: 'warehouse_employee', ar: 'أمين مستودع', en: 'Warehouse Staff' },
  { id: 'task_manager', ar: 'منسق المهام', en: 'Task Manager' },
  { id: 'employee', ar: 'موظف', en: 'Employee' },
];

export const AdminPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === 'ar';
  const { activeFactory, data, refreshWorkspace, user } = useWorkspace();
  const showToast = useAppStore((s) => s.showToast);

  const [tab, setTab] = useState<'approvals' | 'staff' | 'audit'>('approvals');
  const [auditSearch, setAuditSearch] = useState('');
  const [staffOpen, setStaffOpen] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [staffForm, setStaffForm] = useState({
    fullName: '',
    email: '',
    department: '',
    role: 'purchasing_officer' as StaffRole,
  });

  const [appForm, setAppForm] = useState({
    entityType: 'purchase_order',
    entityRef: '',
    title: '',
    amount: '',
    currency: activeFactory?.defaultCurrency || 'USD',
    notes: '',
  });

  const filteredLogs = useMemo(() => {
    if (!auditSearch.trim()) return data.auditLogs;
    const q = auditSearch.toLowerCase();
    return data.auditLogs.filter(
      (l) =>
        l.summaryAr.toLowerCase().includes(q) ||
        l.summaryEn.toLowerCase().includes(q) ||
        (l.entityRef || '').toLowerCase().includes(q) ||
        (l.actorName || '').toLowerCase().includes(q),
    );
  }, [data.auditLogs, auditSearch]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory || !staffForm.fullName.trim() || !staffForm.email.trim()) return;
    setSaving(true);
    try {
      const uid = makeId('mem');
      await createFactoryDoc(
        activeFactory.id,
        'members',
        {
          uid,
          fullName: staffForm.fullName.trim().slice(0, 120),
          email: staffForm.email.trim().slice(0, 160),
          department: staffForm.department.trim().slice(0, 100),
          role: staffForm.role,
          permissions: [staffForm.role],
          status: 'active',
        },
        uid,
      );
      await refreshWorkspace();
      setStaffOpen(false);
      setStaffForm({ fullName: '', email: '', department: '', role: 'purchasing_officer' });
      showToast(isAr ? 'تمت إضافة الموظف وتعيين صلاحياته' : 'Staff member & role added', 'success');
    } catch {
      showToast(isAr ? 'تعذر إضافة الموظف (صلاحية مالك المصنع)' : 'Only factory owner can add members', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory || !appForm.title.trim() || !appForm.entityRef.trim()) return;
    setSaving(true);
    try {
      await createFactoryDoc(activeFactory.id, 'approvals', {
        entityType: appForm.entityType,
        entityRef: appForm.entityRef.trim().slice(0, 60),
        title: appForm.title.trim().slice(0, 200),
        amount: Number(appForm.amount) || 0,
        currency: appForm.currency,
        currentStep: 1,
        totalSteps: 2,
        status: 'pending',
        requestedByName: user?.displayName || user?.email || 'Manager',
        steps: [
          { stepNumber: 1, roleTitle: isAr ? 'مدير القسم / Department Manager' : 'Department Manager', status: 'pending' },
          { stepNumber: 2, roleTitle: isAr ? 'المدير العام / General Manager' : 'General Manager', status: 'pending' },
        ],
        notes: appForm.notes.trim().slice(0, 1500),
      });
      await refreshWorkspace();
      setApprovalOpen(false);
      setAppForm({ entityType: 'purchase_order', entityRef: '', title: '', amount: '', currency: activeFactory.defaultCurrency || 'USD', notes: '' });
      showToast(isAr ? 'تم إرسال طلب الاعتماد بنجاح' : 'Approval workflow submitted', 'success');
    } catch {
      showToast(isAr ? 'فشل إرسال طلب الاعتماد' : 'Failed to create approval', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleApprovalDecision = async (
    rec: ApprovalRecord,
    decision: 'approved' | 'rejected' | 'returned',
  ) => {
    if (!activeFactory || rec.status === 'approved' || rec.status === 'rejected') return;
    const stepNum = rec.currentStep || 1;
    const total = rec.totalSteps || (rec.steps?.length || 1);
    const actor = user?.displayName || user?.email?.split('@')[0] || 'Approver';
    const today = new Date().toISOString().slice(0, 10);

    const updatedSteps = (rec.steps || []).map((st) =>
      st.stepNumber === stepNum
        ? { ...st, status: decision, approverName: actor, decidedAt: today }
        : st,
    );

    const isFinalApprove = decision === 'approved' && stepNum >= total;
    const nextStatus: ApprovalRecord['status'] =
      decision === 'approved' ? (isFinalApprove ? 'approved' : 'pending') : decision;
    const nextStep = decision === 'approved' && !isFinalApprove ? stepNum + 1 : stepNum;

    try {
      await updateFactoryDoc(
        activeFactory.id,
        'approvals',
        rec.id,
        {
          currentStep: nextStep,
          status: nextStatus,
          steps: updatedSteps,
        },
        {
          ar: `قرار اعتماد (${decision}) على ${rec.entityRef} — المرحلة ${stepNum}`,
          en: `Approval decision (${decision}) on ${rec.entityRef} — Step ${stepNum}`,
          ref: rec.entityRef,
        },
      );
      await refreshWorkspace();
      showToast(isAr ? 'تم تسجيل قرار الاعتماد في السجل التدقيقي' : 'Approval decision logged', 'success');
    } catch {
      showToast(isAr ? 'فشل تحديث الاعتماد' : 'Failed to record decision', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${activeFactory ? (isAr ? activeFactory.nameAr : activeFactory.nameEn) : ''} / ${t('nav.admin')}`}
        title={isAr ? 'الاعتمادات والموظفون وسجل التدقيق (RBAC & Audit)' : 'Approvals, Staff Roles & Immutable Audit Log'}
        description={
          isAr
            ? 'إدارة صلاحيات فريق المصنع، مسارات الموافقات متعددة المراحل، وسجل التدقيق غير القابل للتعديل أو الحذف.'
            : 'Manage factory team RBAC permissions, multi-step approval workflows, and tamper-evident audit logs.'
        }
        actions={
          <>
            <ExportPdfButton
              buildReport={() =>
                buildApprovalsReport({ factory: activeFactory, data, isAr })
              }
            />
            {tab === 'staff' && (
              <Button size="sm" icon={<Plus className="w-4 h-4" />} onClick={() => setStaffOpen(true)}>
                {isAr ? 'إضافة موظف' : 'Add Member'}
              </Button>
            )}
            {tab === 'approvals' && (
              <Button size="sm" icon={<Plus className="w-4 h-4" />} onClick={() => setApprovalOpen(true)}>
                {isAr ? 'طلب اعتماد جديد' : 'New Approval'}
              </Button>
            )}
            {tab === 'audit' && (
              <Button
                variant="outline"
                size="sm"
                icon={<Download className="w-4 h-4" />}
                onClick={() =>
                  exportToCsv(
                    'audit_logs',
                    filteredLogs.map((l) => ({
                      Action: l.action,
                      Entity: l.entityType,
                      Ref: l.entityRef || '',
                      Actor: l.actorName || '',
                      Email: l.actorEmail || '',
                      SummaryAr: l.summaryAr,
                      SummaryEn: l.summaryEn,
                    })),
                  )
                }
              >
                {t('common.exportCsv')}
              </Button>
            )}
          </>
        }
      />

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-slate-200 dark:border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setTab('approvals')}
          className={`px-4 min-h-[42px] rounded-lg text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'approvals'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          {isAr ? 'مركز الاعتمادات' : 'Approvals'} ({data.approvals.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('staff')}
          className={`px-4 min-h-[42px] rounded-lg text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'staff'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Users className="w-4 h-4" />
          {isAr ? 'الموظفون والأدوار' : 'Staff & Roles'} ({data.members.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('audit')}
          className={`px-4 min-h-[42px] rounded-lg text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'audit'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <History className="w-4 h-4" />
          {isAr ? 'سجل التدقيق المحمي' : 'Audit Log'} ({data.auditLogs.length})
        </button>
      </div>

      {/* Approvals Tab */}
      {tab === 'approvals' && (
        <div className="space-y-3">
          {data.approvals.length === 0 ? (
            <Surface>
              <EmptyState title={isAr ? 'لا توجد طلبات اعتماد حالياً' : 'No pending approval workflows'} />
            </Surface>
          ) : (
            data.approvals.map((ap) => (
              <Surface key={ap.id} className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                        {ap.entityRef}
                      </span>
                      <StatusLabel status={ap.status} />
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{ap.title}</h3>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {ap.requestedByName} · {ap.amount ? formatMoney(ap.amount, ap.currency || activeFactory?.defaultCurrency) : ''} · {isAr ? `المرحلة ${ap.currentStep || 1} من ${ap.totalSteps || 1}` : `Step ${ap.currentStep || 1} of ${ap.totalSteps || 1}`}
                    </div>
                  </div>
                  {(ap.status === 'pending' || ap.status === 'returned') && (
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
                      <Button size="sm" className="flex-1 sm:flex-initial" icon={<CheckCircle2 className="w-4 h-4" />} onClick={() => handleApprovalDecision(ap, 'approved')}>
                        {isAr ? 'اعتماد' : 'Approve'}
                      </Button>
                      <Button size="sm" variant="outline" className="flex-1 sm:flex-initial" icon={<RotateCcw className="w-3.5 h-3.5" />} onClick={() => handleApprovalDecision(ap, 'returned')}>
                        {isAr ? 'إرجاع' : 'Return'}
                      </Button>
                      <Button size="sm" variant="danger" className="flex-1 sm:flex-initial" icon={<XCircle className="w-3.5 h-3.5" />} onClick={() => handleApprovalDecision(ap, 'rejected')}>
                        {isAr ? 'رفض' : 'Reject'}
                      </Button>
                    </div>
                  )}
                </div>
                {(ap.steps?.length || 0) > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {(ap.steps || []).map((st) => (
                      <div key={st.stepNumber} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{st.stepNumber}. {st.roleTitle}</span>
                          <StatusLabel status={st.status} />
                        </div>
                        {st.approverName && <div className="text-[11px] text-slate-500 mt-1">{st.approverName} · {st.decidedAt}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </Surface>
            ))
          )}
        </div>
      )}

      {/* Staff Tab */}
      {tab === 'staff' && (
        <Surface padding={false}>
          {/* Mobile Staff Cards */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {data.members.map((m) => {
              const roleObj = STAFF_ROLES.find((r) => r.id === m.role);
              return (
                <div key={m.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white truncate">{m.fullName}</div>
                      <div className="font-mono text-xs text-slate-500 truncate">{m.email}</div>
                    </div>
                    <StatusLabel status={m.status} />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs pt-1">
                    <span className="font-semibold text-blue-600 dark:text-blue-400">
                      {roleObj ? (isAr ? roleObj.ar : roleObj.en) : m.role}
                    </span>
                    <span className="text-slate-500">{m.department || '-'}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Staff Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs text-slate-500">
                  <th className="text-start font-semibold px-4 py-3">{isAr ? 'الاسم الكامل' : 'Full Name'}</th>
                  <th className="text-start font-semibold px-4 py-3">{isAr ? 'البريد الإلكتروني' : 'Email'}</th>
                  <th className="text-start font-semibold px-4 py-3">{isAr ? 'القسم' : 'Department'}</th>
                  <th className="text-start font-semibold px-4 py-3">{isAr ? 'الدور الوظيفي (RBAC)' : 'Role'}</th>
                  <th className="text-start font-semibold px-4 py-3">{isAr ? 'الحالة' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.members.map((m) => {
                  const roleObj = STAFF_ROLES.find((r) => r.id === m.role);
                  return (
                    <tr key={m.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{m.fullName}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">{m.email}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{m.department || '-'}</td>
                      <td className="px-4 py-3 font-medium text-blue-600 dark:text-blue-400">
                        {roleObj ? (isAr ? roleObj.ar : roleObj.en) : m.role}
                      </td>
                      <td className="px-4 py-3"><StatusLabel status={m.status} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Surface>
      )}

      {/* Immutable Audit Log Tab */}
      {tab === 'audit' && (
        <div className="space-y-4">
          <Surface>
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder={isAr ? 'بحث في سجل التدقيق...' : 'Filter audit events...'}
                className={`${inputClass} ps-9`}
              />
            </div>
          </Surface>
          <Surface padding={false}>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredLogs.map((l) => (
                <div key={l.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {isAr ? l.summaryAr : l.summaryEn}
                    </div>
                    <div className="text-slate-500">
                      <span className="font-mono text-blue-600 dark:text-blue-400">{l.entityType}</span>
                      {l.entityRef ? ` · ${l.entityRef}` : ''} · {l.actorName || l.actorEmail}
                    </div>
                  </div>
                  <span className="font-mono text-slate-400 shrink-0 uppercase">{l.action}</span>
                </div>
              ))}
            </div>
          </Surface>
        </div>
      )}

      {/* Add Staff Modal */}
      <Modal open={staffOpen} onClose={() => setStaffOpen(false)} title={isAr ? 'إضافة موظف وتحديد دوره' : 'Add Factory Staff Member'} size="md">
        <form onSubmit={handleAddMember} className="space-y-4">
          <Field label={isAr ? 'الاسم الكامل' : 'Full Name'} required>
            <input required value={staffForm.fullName} onChange={(e) => setStaffForm({ ...staffForm, fullName: e.target.value })} className={inputClass} />
          </Field>
          <Field label={isAr ? 'البريد الإلكتروني' : 'Email'} required>
            <input type="email" required value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} className={inputClass} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={isAr ? 'القسم' : 'Department'}>
              <input value={staffForm.department} onChange={(e) => setStaffForm({ ...staffForm, department: e.target.value })} className={inputClass} />
            </Field>
            <Field label={isAr ? 'الدور الوظيفي' : 'RBAC Role'}>
              <select value={staffForm.role} onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value as StaffRole })} className={inputClass}>
                {STAFF_ROLES.map((r) => (
                  <option key={r.id} value={r.id}>{isAr ? r.ar : r.en}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => setStaffOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" loading={saving} className="w-full sm:w-auto">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      {/* New Approval Modal */}
      <Modal open={approvalOpen} onClose={() => setApprovalOpen(false)} title={isAr ? 'إنشاء طلب اعتماد إداري / مالي' : 'Submit Approval Request'} size="md">
        <form onSubmit={handleCreateApproval} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={isAr ? 'نوع السجل' : 'Entity Type'}>
              <select value={appForm.entityType} onChange={(e) => setAppForm({ ...appForm, entityType: e.target.value })} className={inputClass}>
                <option value="purchase_order">Purchase Order</option>
                <option value="requisition">Purchase Requisition</option>
                <option value="payment">Payment / Transfer</option>
                <option value="customs">Customs Release</option>
              </select>
            </Field>
            <Field label={isAr ? 'المرجع' : 'Reference #'} required>
              <input required value={appForm.entityRef} onChange={(e) => setAppForm({ ...appForm, entityRef: e.target.value })} placeholder="PO-2026-..." className={`${inputClass} font-mono`} />
            </Field>
          </div>
          <Field label={isAr ? 'موضوع الاعتماد' : 'Approval Title'} required>
            <input required value={appForm.title} onChange={(e) => setAppForm({ ...appForm, title: e.target.value })} className={inputClass} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={isAr ? 'القيمة المالية' : 'Amount'}>
              <input type="number" step="0.01" value={appForm.amount} onChange={(e) => setAppForm({ ...appForm, amount: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label={isAr ? 'العملة' : 'Currency'}>
              <input value={appForm.currency} onChange={(e) => setAppForm({ ...appForm, currency: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
          </div>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => setApprovalOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" loading={saving} className="w-full sm:w-auto">{isAr ? 'إرسال للاعتماد' : 'Submit'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
