import { Pencil, Trash2 } from 'lucide-react';

const MasterRowActions = ({
  itemLabel,
  canEdit = false,
  canDelete = false,
  isReadOnly = false,
  canDeleteRow = true,
  onEdit,
  onDelete,
}) => {
  const showEdit = canEdit && !isReadOnly;
  const showDelete = canDelete && !isReadOnly;

  if (!showEdit && !showDelete) {
    return <span className="text-xs text-(--color-text-muted)">—</span>;
  }

  const label = itemLabel ?? 'master record';
  const deleteUnavailable = canDeleteRow === false;

  return (
    <div role="group" aria-label={`${label} actions`} className="flex items-center gap-3">
      {showEdit && (
        <button
          type="button"
          aria-label={`Edit ${label}`}
          onClick={onEdit}
          className="text-(--color-accent)"
        >
          <Pencil size={16} aria-hidden="true" />
        </button>
      )}
      {showDelete && (
        <button
          type="button"
          aria-label={`Delete ${label}`}
          title={deleteUnavailable ? `${label} is in use and cannot be deleted.` : `Delete ${label}`}
          disabled={deleteUnavailable}
          onClick={onDelete}
          className="mr-2 text-red-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

export default MasterRowActions;
