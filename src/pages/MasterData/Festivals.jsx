import { useCallback, useMemo, useState } from 'react';
import { CalendarDays, Plus, RefreshCw, Search } from 'lucide-react';
import {
  useCreateHolidayMutation,
  useDeleteHolidayMutation,
  useGetHolidaysQuery,
  useGetPlantsQuery,
  useUpdateHolidayMutation,
} from '../../store/api';
import usePermission from '../../hooks/usePermission';
import { useToast } from '../../contexts/ToastContext';
import SectionCard from '../../components/SectionCard';
import PageTable from '../../components/PageTable';
import MasterRowActions from '../../components/MasterRowActions';
import InputField from '../../components/InputField';
import Switch from '../../components/Switch';
import ConfirmDelete from '../../components/ConfirmDelete';
import Button from '../../components/Button';
import { Feedback } from '../../components/Feedback';
import { getApiErrorMessage } from '../../components/feedbackUtils';
import { useRenderPerformance } from '../../utils/performance';
import AddEditFestival from './AddEditFestival';

const unwrap = (value) => Array.isArray(value) ? value : value?.data ?? [];
const formatDate = (value) => {
  const datePart = typeof value === 'string' ? value.slice(0, 10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return '—';

  const [year, month, day] = datePart.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return '—';
  return date.toLocaleDateString();
};

const Festivals = () => {
  const toast = useToast();
  const { canCreate, canEdit, canDelete, isReadOnly } = usePermission('/festivals');
  const { data, isLoading, isFetching, isError, refetch } = useGetHolidaysQuery({ all: true });
  const { data: plantsData, isLoading: plantsLoading } = useGetPlantsQuery();
  const [createHoliday, { isLoading: creating }] = useCreateHolidayMutation();
  const [updateHoliday, { isLoading: updating }] = useUpdateHolidayMutation();
  const [deleteHoliday] = useDeleteHolidayMutation();
  const [search, setSearch] = useState('');
  const [editor, setEditor] = useState({ open: false, festival: null });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const holidays = unwrap(data);
  const plants = unwrap(plantsData);

  useRenderPerformance('getHolidays', data);
  useRenderPerformance('getPlants', plantsData);

  const handleRefresh = useCallback(async () => {
    try {
      await refetch().unwrap();
    } catch (error) {
      toast(getApiErrorMessage(error, 'Unable to refresh holidays.'), 'error');
    }
  }, [refetch, toast]);

  const plantMap = useMemo(() => Object.fromEntries(plants.map((plant) => [plant.id, plant])), [plants]);
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return holidays.filter((holiday) => [holiday.name, holiday.description, formatDate(holiday.holiday_date)].some((value) => !query || String(value ?? '').toLowerCase().includes(query)));
  }, [holidays, search]);

  const handleSave = async ({ id, ...payload }) => {
    if (!payload.plant_id.length || !payload.name || !payload.holiday_date) {
      toast('Select at least one plant, name, and date.', 'error');
      return;
    }
    try {
      if (id) await updateHoliday({ id, ...payload }).unwrap();
      else await createHoliday(payload).unwrap();
      toast(id ? 'Holiday updated successfully.' : 'Holiday created successfully.', 'success');
      setEditor({ open: false, festival: null });
    } catch (error) {
      toast(getApiErrorMessage(error, 'Unable to save holiday.'), 'error');
    }
  };

  const handleDelete = async () => {
    try {
      await deleteHoliday(deleteTarget.id).unwrap();
      toast('Holiday deleted successfully.', 'success');
      setDeleteTarget(null);
    } catch (error) {
      toast(getApiErrorMessage(error, 'Unable to delete holiday.'), 'error');
    }
  };

  const handleStatusChange = useCallback(async (holiday) => {
    if (!canEdit || isReadOnly) return;
    const newStatus = Number(holiday.status) === 1 ? 0 : 1;
    setTogglingId(holiday.id);
    try {
      await updateHoliday({ id: holiday.id, status: newStatus }).unwrap();
      toast('Holiday status updated.', 'success');
    } catch (error) {
      toast(getApiErrorMessage(error, 'Unable to update holiday status.'), 'error');
    } finally {
      setTogglingId(null);
    }
  }, [canEdit, isReadOnly, toast, updateHoliday]);

  const columns = useMemo(() => [
    { key: 'name', label: 'Holiday', render: (holiday) => <div className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-(--color-accent) text-white"><CalendarDays size={14} /></span><span className="font-medium">{holiday.name}</span></div> },
    { key: 'holiday_date', label: 'Date', render: (holiday) => formatDate(holiday.holiday_date) },
    { key: 'plant_id', label: 'Plants', render: (holiday) => (holiday.plant_id ?? []).map((id) => plantMap[id]?.name ?? `#${id}`).join(', ') || '—' },
    {
      key: 'status',
      label: 'Active',
      render: (holiday) => (
        <Switch
          checked={Number(holiday.status) === 1}
          disabled={!canEdit || isReadOnly}
          loading={togglingId === holiday.id}
          onClick={() => handleStatusChange(holiday)}
          ariaLabel={Number(holiday.status) === 1 ? 'Active' : 'Inactive'}
        />
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      sortable: false,
      render: (holiday) => (
        <MasterRowActions
          itemLabel={`holiday ${holiday.name}`}
          canEdit={canEdit}
          canDelete={canDelete}
          isReadOnly={isReadOnly}
          canDeleteRow={holiday.can_delete}
          onEdit={() => setEditor({ open: true, festival: holiday })}
          onDelete={() => setDeleteTarget(holiday)}
        />
      ),
    },
  ], [canDelete, canEdit, handleStatusChange, isReadOnly, plantMap, togglingId]);

  return (
    <div className=" max-w-7xl mx-auto space-y-4 p-4 sm:p-6">
      {/* <SectionCard title="Festivals & Holidays" onRefresh={handleRefresh} action={canCreate && !isReadOnly && <Button onClick={() => setEditor({ open: true, festival: null })} className="flex items-center gap-1.5"><Plus size={15} /> Add Holiday</Button>}> */}
      <div className="flex justify-between mb-4">
        <div className="max-w-0 flex-1 sm:max-w-xs">
          <InputField value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search holidays" leftIcon={<Search size={16} />} />
        </div>
        <div className="flex items-center gap-2">
          {canCreate && !isReadOnly && <Button onClick={() => setEditor({ open: true, festival: null })} className="flex items-center gap-1.5 p-2.5"><Plus size={15} className="hover:scale-140" /> </Button>}
          <Button
            type="button"
            variant="ghost"
            aria-label="Refresh Holidays"
            title="Refresh Holidays"
            onClick={handleRefresh}
            disabled={isFetching}
            className="flex items-center justify-center p-2.5 disabled:cursor-wait disabled:opacity-60"
          >
            <RefreshCw size={16} className={`transition-transform duration-200 ${isFetching ? 'animate-spin' : 'hover:scale-110'}`} />
          </Button>
        </div>
      </div>
      {isError ? <Feedback type="error" title="Unable to load holidays" message="Please refresh the page and try again." /> : <PageTable columns={columns} rows={filtered} total={filtered.length} label="holidays" isLoading={isLoading} />}
      {/* </SectionCard> */}
      <AddEditFestival key={`${editor.open}-${editor.festival?.id ?? 'new'}`} isOpen={editor.open} festival={editor.festival} plants={plants} plantsLoading={plantsLoading} saving={creating || updating} onClose={() => setEditor({ open: false, festival: null })} onSubmit={handleSave} />
      <ConfirmDelete isOpen={Boolean(deleteTarget)} title="Delete Holiday" message={`Delete holiday "${deleteTarget?.name}"? This cannot be undone.`} onConfirm={handleDelete} onCancel={() => setDeleteTarget(null)} />
    </div>
  );
};

export default Festivals;
