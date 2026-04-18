"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface ConfirmationDialogProps {
  open: boolean;
  title: string;
  description: string;
  details: string[];
  confirmWord: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
}

export function ConfirmationDialog({
  open,
  title,
  description,
  details,
  confirmWord,
  confirmLabel,
  onConfirm,
  onCancel,
  loading,
}: ConfirmationDialogProps) {
  const [input, setInput] = useState("");
  const isConfirmed = input.trim().toUpperCase() === confirmWord.toUpperCase();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          {/* Backdrop */}
          <motion.div
            className="absolute inset-0 bg-black/30 backdrop-blur-sm"
            onClick={onCancel}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />

          {/* Dialog */}
          <motion.div
            className="relative w-full max-w-[420px] rounded-2xl bg-bg-elevated p-6 shadow-xl"
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
          >
            <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[#C45D3E]">
              {title}
            </h2>

            <p className="mt-2 text-sm text-text-secondary leading-relaxed">
              {description}
            </p>

            {details.length > 0 && (
              <ul className="mt-3 space-y-1 rounded-xl bg-[#C45D3E]/5 border border-[#C45D3E]/15 px-4 py-3">
                {details.map((detail) => (
                  <li
                    key={detail}
                    className="flex items-start gap-2 text-[13px] text-text-primary"
                  >
                    <span className="mt-0.5 text-[#C45D3E]">&#x2022;</span>
                    {detail}
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4">
              <label className="text-xs font-medium text-text-secondary">
                Type <span className="font-bold text-text-primary">{confirmWord}</span> to confirm
              </label>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={confirmWord}
                disabled={loading}
                className="mt-1.5 w-full rounded-xl border border-border-subtle bg-bg-primary px-4 py-2.5 text-sm text-text-primary placeholder:text-text-secondary/40 focus:border-[#C45D3E]/40 focus:outline-none focus:ring-2 focus:ring-[#C45D3E]/15 disabled:opacity-50"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter" && isConfirmed && !loading) onConfirm();
                  if (e.key === "Escape") onCancel();
                }}
              />
            </div>

            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                onClick={onCancel}
                disabled={loading}
                className="rounded-lg px-4 py-2 text-sm text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50"
                style={{ transitionDuration: "var(--duration-micro)" }}
              >
                Cancel
              </button>
              <button
                onClick={onConfirm}
                disabled={!isConfirmed || loading}
                className="rounded-lg bg-[#C45D3E] px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                style={{ transitionDuration: "var(--duration-micro)" }}
              >
                {loading ? "Resetting..." : confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
