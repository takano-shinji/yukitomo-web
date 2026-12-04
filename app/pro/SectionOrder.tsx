"use client";

import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type Announcements, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { focusRing } from "@/app/shop/ui";
import { SECTION_LABELS, type ProSection } from "@/lib/pro/shared";

const ANNOUNCEMENTS: Announcements = {
  onDragStart: () => "持ち上げました。上下の矢印キーで動かせます。",
  onDragOver: ({ over }) => (over ? "位置を移しました。" : "並びの外です。"),
  onDragEnd: ({ over }) => (over ? "置きました。「保存する」を押すと公開ページに出ます。" : "元に戻しました。"),
  onDragCancel: () => "取り消しました。",
};

const fixedCls = "flex min-h-11 items-center rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 text-sm text-gray-500";

/**
 * 公開ページの並び順。レッスンメニュー・カレンダー・販売アイテムの3つをドラッグで並べ替える。
 * 基本情報は一番上、よくある質問は一番下で固定。保存はページ情報の「保存する」でまとめて行う。
 */
export default function SectionOrder({ value, onChange }: { value: ProSection[]; onChange: (v: ProSection[]) => void }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    onChange(arrayMove(value, value.indexOf(active.id as ProSection), value.indexOf(over.id as ProSection)));
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="pb-1 text-sm font-bold text-[#3d3d3d]">公開ページの並び順</legend>
      <p className="text-xs text-gray-500">左の「⠿」をつまんで上下に動かします。並べ替えたら、下の「保存する」を押してください。</p>
      <div className={fixedCls}>基本情報・私のレッスン（いつも一番上）</div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
        accessibility={{ announcements: ANNOUNCEMENTS, screenReaderInstructions: { draggable: "並び替えるには、スペースキーで持ち上げ、上下の矢印キーで動かし、もう一度スペースキーで置きます。Esc で取り消します。" } }}
      >
        <SortableContext items={value} strategy={verticalListSortingStrategy}>
          <ol className="flex flex-col gap-2">
            {value.map((key, i) => (
              <Row key={key} id={key} label={SECTION_LABELS[key]} index={i + 1} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      <div className={fixedCls}>よくある質問（いつも一番下）</div>
      <p className="text-xs text-gray-500">中身がないもの（販売アイテムが0件など）は、公開ページには出ません。</p>
    </fieldset>
  );
}

function Row({ id, label, index }: { id: ProSection; label: string; index: number }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex min-h-12 items-center gap-3 rounded-lg border border-gray-200 bg-white px-3 ${isDragging ? "relative z-10 opacity-90 shadow-lg" : ""}`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`「${label}」の並び順を動かす`}
        className={`-ml-1 flex h-10 w-8 shrink-0 cursor-grab touch-none items-center justify-center rounded text-xl text-gray-400 hover:bg-gray-100 hover:text-gray-600 active:cursor-grabbing ${focusRing}`}
      >
        <span aria-hidden>⠿</span>
      </button>
      <span className="w-5 text-sm font-bold text-[#1a3060]">{index}</span>
      <span className="text-sm font-bold text-[#3d3d3d]">{label}</span>
    </li>
  );
}
