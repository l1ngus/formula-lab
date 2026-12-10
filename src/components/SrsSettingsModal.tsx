import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { SrsSettings } from '../types/srs';
import { DEFAULT_SRS_SETTINGS } from '../utils/fsrs';
import { ResponsiveModal } from './ResponsiveModal';

interface SrsSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: SrsSettings;
  onUpdateSettings: (next: SrsSettings) => void;
  onResetProgress?: () => void;
  resetLabel?: string;
}

export const SrsSettingsModal: React.FC<SrsSettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onResetProgress,
  resetLabel = 'Сбросить прогресс SRS',
}) => {
  const [confirmReset, setConfirmReset] = useState(false);

  const retentionPercent = Math.round(settings.desiredRetention * 100);

  const handleClose = () => {
    setConfirmReset(false);
    onClose();
  };

  return (
    <ResponsiveModal
      isOpen={isOpen}
      onClose={handleClose}
      title="Настройки FSRS"
      testId="srs-settings-modal"
    >
      <div className="space-y-5">
        {/* Desired Retention */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="fsrs-retention-range"
              className="text-xs font-semibold text-[#141413] dark:text-[#F2F0E8]"
            >
              Целевое запоминание
            </label>
            <span className="text-xs font-mono-tabular font-semibold text-[#2563EB] dark:text-[#3B82F6]">
              {retentionPercent}%
            </span>
          </div>
          <input
            id="fsrs-retention-range"
            type="range"
            min={75}
            max={97}
            step={1}
            value={retentionPercent}
            onChange={(e) => {
              const val = Number(e.target.value) / 100;
              onUpdateSettings({
                ...settings,
                desiredRetention: Number(val.toFixed(2)),
              });
            }}
            className="w-full accent-[#2563EB] dark:accent-[#3B82F6] cursor-pointer"
          />
          <p className="text-[11px] leading-relaxed text-[#63625E] dark:text-[#9E9C94]">
            Вероятность вспомнить формулу к моменту следующего показа. Значение 90% оптимально по соотношению времени и надёжности; повышение до 95% заметно учащает повторения.
          </p>
        </div>

        {/* Daily Quotas */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="fsrs-new-limit"
              className="block text-xs font-medium text-[#63625E] dark:text-[#9E9C94] mb-1.5"
            >
              Новых в день
            </label>
            <input
              id="fsrs-new-limit"
              type="number"
              min={0}
              max={200}
              value={settings.newCardsPerDay}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (Number.isNaN(parsed)) return;
                onUpdateSettings({
                  ...settings,
                  newCardsPerDay: Math.max(0, Math.min(200, Math.round(parsed))),
                });
              }}
              className="w-full min-h-[44px] md:min-h-[38px] px-3 text-base md:text-xs font-mono-tabular rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
            />
          </div>

          <div>
            <label
              htmlFor="fsrs-review-limit"
              className="block text-xs font-medium text-[#63625E] dark:text-[#9E9C94] mb-1.5"
            >
              Повторений в день
            </label>
            <input
              id="fsrs-review-limit"
              type="number"
              min={0}
              max={999}
              value={settings.maxReviewsPerDay}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (Number.isNaN(parsed)) return;
                onUpdateSettings({
                  ...settings,
                  maxReviewsPerDay: Math.max(0, Math.min(999, Math.round(parsed))),
                });
              }}
              className="w-full min-h-[44px] md:min-h-[38px] px-3 text-base md:text-xs font-mono-tabular rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
            />
          </div>
        </div>

        {/* Learning steps info */}
        <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2 text-xs">
          <span className="text-[#63625E] dark:text-[#9E9C94]">
            Шаги обучения (FSRS)
          </span>
          <span className="font-mono-tabular text-[#141413] dark:text-[#F2F0E8]">
            {settings.learningStepsMinutes.map((m) => `${m} мин`).join(' → ')}
          </span>
        </div>

        {/* Actions */}
        <div className="pt-2 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onUpdateSettings({ ...DEFAULT_SRS_SETTINGS })}
            className="tactile-key w-full min-h-[40px] px-3 rounded-[10px] text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#63625E] dark:text-[#9E9C94]" />
            <span>Вернуть параметры по умолчанию</span>
          </button>

          {onResetProgress && (
            <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.07]">
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  data-testid="srs-reset-trigger-btn"
                  className="w-full min-h-[40px] px-3 rounded-[10px] text-xs font-medium text-[#E11D48] dark:text-[#F43F5E] bg-rose-500/[0.08] border border-rose-500/20 hover:bg-rose-500/[0.14] active:scale-[0.98] transition-[background-color,transform] duration-140 cursor-pointer"
                >
                  {resetLabel}
                </button>
              ) : (
                <div className="p-3 rounded-[10px] bg-rose-500/[0.08] border border-rose-500/25 space-y-2.5">
                  <p className="text-xs text-[#E11D48] dark:text-[#F43F5E] font-medium">
                    История повторений и интервалы будут удалены без возможности отмены.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="tactile-key min-h-[36px] rounded-[8px] text-xs font-medium cursor-pointer"
                    >
                      Отмена
                    </button>
                    <button
                      type="button"
                      data-testid="srs-reset-confirm-btn"
                      onClick={() => {
                        onResetProgress();
                        setConfirmReset(false);
                        onClose();
                      }}
                      className="min-h-[36px] rounded-[8px] text-xs font-semibold bg-[#E11D48] text-white hover:bg-[#BE123C] active:scale-[0.97] transition-[background-color,transform] duration-120 cursor-pointer"
                    >
                      Сбросить
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </ResponsiveModal>
  );
};
