import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import TaskCard from './TaskCard';

function KanbanColumn({
  column,
  tasks,
  onCreateTask,
  onSelectTask,
  onRenameColumn,
  onDeleteColumn,
  canDeleteColumn,
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `col:${column._id}`,
    data: { type: 'column', columnId: column._id },
  });

  const [addingTask, setAddingTask] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [editingCol, setEditingCol] = useState(false);
  const [colTitle, setColTitle] = useState(column.title);

  async function handleAddTask(e) {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    setNewTitle('');
    setAddingTask(false);
    await onCreateTask(column._id, trimmed);
  }

  async function handleRenameSubmit(e) {
    e.preventDefault();
    const trimmed = colTitle.trim();
    if (!trimmed || trimmed === column.title) {
      setEditingCol(false);
      setColTitle(column.title);
      return;
    }
    await onRenameColumn(column._id, trimmed);
    setEditingCol(false);
  }

  return (
    <div
      className={`flex max-h-[calc(100vh-13.5rem)] w-80 shrink-0 flex-col rounded-2xl border bg-slate-100/90 transition ${
        isOver ? 'border-indigo-400 bg-indigo-50/60' : 'border-slate-200/90'
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-3">
        {editingCol ? (
          <form
            onSubmit={handleRenameSubmit}
            className="flex flex-1 items-center gap-1.5"
          >
            <input
              type="text"
              autoFocus
              value={colTitle}
              onChange={(e) => setColTitle(e.target.value)}
              className="w-full rounded-md border border-indigo-400 bg-white px-2 py-1 text-sm font-semibold text-slate-900 outline-none"
            />
            <button
              type="submit"
              className="rounded p-1 text-emerald-600 hover:bg-emerald-50"
            >
              <Check className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingCol(false);
                setColTitle(column.title);
              }}
              className="rounded p-1 text-slate-400 hover:bg-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <>
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="truncate text-sm font-semibold text-slate-800">
                {column.title}
              </h3>
              <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-xs font-semibold text-slate-600">
                {tasks.length}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Rename column"
                onClick={() => {
                  setColTitle(column.title);
                  setEditingCol(true);
                }}
                className="rounded p-1 text-slate-400 transition hover:bg-slate-200/80 hover:text-slate-700"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              {canDeleteColumn && tasks.length === 0 && (
                <button
                  type="button"
                  title="Delete empty column"
                  onClick={() => onDeleteColumn(column._id)}
                  className="rounded p-1 text-slate-400 transition hover:bg-rose-100 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <div
        ref={setNodeRef}
        className="kanban-scroll flex flex-1 flex-col gap-2.5 overflow-y-auto px-3 pb-3 min-h-16"
      >
        <SortableContext
          items={tasks.map((t) => t._id)}
          strategy={verticalListSortingStrategy}
        >
          {tasks.map((task) => (
            <TaskCard key={task._id} task={task} onClick={onSelectTask} />
          ))}
        </SortableContext>

        {tasks.length === 0 && !addingTask && (
          <div className="rounded-xl border border-dashed border-slate-300/80 px-3 py-6 text-center text-xs text-slate-400">
            Drop tasks here or add one below
          </div>
        )}
      </div>

      <div className="border-t border-slate-200/70 p-2.5">
        {addingTask ? (
          <form onSubmit={handleAddTask} className="space-y-2">
            <input
              type="text"
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Enter task title..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Add Card
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddingTask(false);
                  setNewTitle('');
                }}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-200"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAddingTask(true)}
            className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-200/70 hover:text-slate-900"
          >
            <Plus className="h-4 w-4" />
            Add task
          </button>
        )}
      </div>
    </div>
  );
}

export default function KanbanBoard({
  columns,
  tasks,
  allTasks,
  onCreateTask,
  onMoveTask,
  onSelectTask,
  onAddColumn,
  onRenameColumn,
  onDeleteColumn,
}) {
  const [activeTask, setActiveTask] = useState(null);
  const [addingColumn, setAddingColumn] = useState(false);
  const [newColTitle, setNewColTitle] = useState('');

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const sortedColumns = useMemo(
    () => [...(columns || [])].sort((a, b) => a.position - b.position),
    [columns]
  );

  const tasksByColumn = useMemo(() => {
    const grouped = new Map();
    sortedColumns.forEach((col) => grouped.set(col._id, []));

    for (const task of tasks) {
      const colList = grouped.get(task.columnId);
      if (colList) {
        colList.push(task);
      }
    }

    for (const list of grouped.values()) {
      list.sort((a, b) => a.position - b.position);
    }

    return grouped;
  }, [sortedColumns, tasks]);

  function handleDragStart({ active }) {
    const found = (allTasks || tasks).find((t) => t._id === active.id);
    setActiveTask(found || null);
  }

  function handleDragEnd({ active, over }) {
    setActiveTask(null);
    if (!over) return;

    const taskSource = allTasks || tasks;
    const draggedTask = taskSource.find((t) => t._id === active.id);
    if (!draggedTask) return;

    const overId = String(over.id);
    let targetColumnId;
    let targetPosition;

    if (overId.startsWith('col:')) {
      targetColumnId = overId.slice(4);
      const targetFullList = taskSource
        .filter(
          (t) => t.columnId === targetColumnId && t._id !== draggedTask._id
        )
        .sort((a, b) => a.position - b.position);
      targetPosition = targetFullList.length;
    } else {
      const overTask = taskSource.find((t) => t._id === overId);
      if (!overTask) return;
      targetColumnId = overTask.columnId;

      const fullTargetList = taskSource
        .filter((t) => t.columnId === targetColumnId)
        .sort((a, b) => a.position - b.position);

      const withoutActive = fullTargetList.filter(
        (t) => t._id !== draggedTask._id
      );
      const overIndex = fullTargetList.findIndex(
        (t) => t._id === overTask._id
      );

      targetPosition =
        overIndex === -1
          ? withoutActive.length
          : Math.min(overIndex, withoutActive.length);
    }

    if (
      draggedTask.columnId === targetColumnId &&
      draggedTask.position === targetPosition
    ) {
      return;
    }

    onMoveTask(draggedTask._id, targetColumnId, targetPosition);
  }

  async function handleCreateColumn(e) {
    e.preventDefault();
    const trimmed = newColTitle.trim();
    if (!trimmed) return;
    setNewColTitle('');
    setAddingColumn(false);
    await onAddColumn(trimmed);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveTask(null)}
    >
      <div className="kanban-scroll flex items-start gap-5 overflow-x-auto pb-6">
        {sortedColumns.map((column) => (
          <KanbanColumn
            key={column._id}
            column={column}
            tasks={tasksByColumn.get(column._id) || []}
            onCreateTask={onCreateTask}
            onSelectTask={onSelectTask}
            onRenameColumn={onRenameColumn}
            onDeleteColumn={onDeleteColumn}
            canDeleteColumn={sortedColumns.length > 1}
          />
        ))}

        <div className="w-72 shrink-0">
          {addingColumn ? (
            <form
              onSubmit={handleCreateColumn}
              className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm"
            >
              <input
                type="text"
                autoFocus
                value={newColTitle}
                onChange={(e) => setNewColTitle(e.target.value)}
                placeholder="Column title (e.g. QA)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Add Column
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingColumn(false);
                    setNewColTitle('');
                  }}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setAddingColumn(true)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white/60 px-4 py-3.5 text-sm font-medium text-slate-600 transition hover:border-indigo-300 hover:bg-white hover:text-indigo-600"
            >
              <Plus className="h-4 w-4" />
              Add Column
            </button>
          )}
        </div>
      </div>

      <DragOverlay>
        {activeTask ? <TaskCard task={activeTask} isOverlay /> : null}
      </DragOverlay>
    </DndContext>
  );
}
