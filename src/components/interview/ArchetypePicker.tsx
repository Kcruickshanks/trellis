"use client";

import { motion, AnimatePresence } from "framer-motion";
import { ARCHETYPES } from "@/lib/agent-management/archetypes";

interface ArchetypePickerProps {
  selectedArchetype: string | null;
  onSelect: (archetypeId: string) => void;
  visible: boolean;
}

export function ArchetypePicker({
  selectedArchetype,
  onSelect,
  visible,
}: ArchetypePickerProps) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          transition={{ duration: 0.3, ease: "easeOut" }}
          className="flex flex-wrap justify-center gap-3 px-6 py-4"
        >
          {Object.values(ARCHETYPES).map((archetype) => {
            const isSelected = selectedArchetype === archetype.id;
            return (
              <button
                key={archetype.id}
                onClick={() => onSelect(archetype.id)}
                className="w-[130px] rounded-xl border-2 bg-bg-elevated p-4 text-center transition-all duration-150 hover:-translate-y-0.5"
                style={{
                  borderColor: archetype.color,
                  backgroundColor: isSelected ? `${archetype.color}10` : "white",
                  borderWidth: isSelected ? 3 : 2,
                  boxShadow: isSelected
                    ? `0 4px 12px ${archetype.color}30`
                    : "none",
                }}
              >
                <div className="mb-2 text-[28px]">{archetype.emoji}</div>
                <div
                  className="text-sm font-bold"
                  style={{ color: archetype.color }}
                >
                  {archetype.name}
                </div>
                <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
                  {archetype.description.split(",")[0]}
                </div>
                {isSelected && (
                  <div
                    className="mt-1.5 text-[10px]"
                    style={{ color: archetype.color }}
                  >
                    ✓ Selected
                  </div>
                )}
              </button>
            );
          })}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
