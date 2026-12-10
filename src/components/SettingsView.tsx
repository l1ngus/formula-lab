import React, { useState } from 'react';
import { FileJson, Moon, Sliders, Trash2 } from 'lucide-react';
import { DifficultyMode, FormulaModule } from '../types/formula';
import {
  IOSAlert,
  IOSInsetGroup,
  IOSListRow,
  IOSSegmentedControl,
  IOSSwitch,
} from './ios/IOSPrimitives';
import { ImportExportSheet } from './ImportExportSheet';

interface SettingsViewProps {
  theme: 'dark' | 'light';
  onToggleTheme: (next: 'dark' | 'light') => void;
  difficulty: DifficultyMode;
  onChangeDifficulty: (mode: DifficultyMode) => void;
  modules: FormulaModule[];
  onImportModules: (imported: FormulaModule[]) => void;
  onResetAllData: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  theme,
  onToggleTheme,
  difficulty,
  onChangeDifficulty,
  modules,
  onImportModules,
  onResetAllData,
}) => {
  const [isIOSheetOpen, setIsIOSheetOpen] = useState(false);
  const [isResetAlertOpen, setIsResetAlertOpen] = useState(false);

  return (
    <div className="pb-6">
      {/* Large Title */}
      <div className="px-4 pt-2 pb-4">
        <h1 className="text-2xl font-bold tracking-tight text-[#141413] dark:text-[#F2F0E8]">
          Настройки
        </h1>
      </div>

      <div className="space-y-6">
        {/* Appearance */}
        <IOSInsetGroup header="Оформление">
          <IOSListRow
            isLast
            leadingIcon={
              <span className="flex h-[30px] w-[30px] items-center justify-center rounded-[7px] bg-[#181816] text-[#F6F5F1] dark:bg-[#F2F0E8] dark:text-[#141413]">
                <Moon className="w-[16px] h-[16px]" />
              </span>
            }
            trailing={
              <IOSSwitch
                id="ios-theme-switch"
                checked={theme === 'dark'}
                onChange={(checked) => onToggleTheme(checked ? 'dark' : 'light')}
                ariaLabel="Тёмная тема"
              />
            }
          >
            <span>Тёмная тема</span>
          </IOSListRow>
        </IOSInsetGroup>

        {/* Training Difficulty */}
        <IOSInsetGroup
          header="Тренажёр"
          footer="В режиме «+ Знаки» требуется расставлять не только символы, но и математические операции."
        >
          <IOSListRow
            isLast
            leadingIcon={
              <span className="flex h-[30px] w-[30px] items-center justify-center rounded-[7px] bg-[#2563EB] text-white">
                <Sliders className="w-[16px] h-[16px]" />
              </span>
            }
          >
            <div className="flex flex-col gap-2.5 py-0.5">
              <span>Сложность по умолчанию</span>
              <IOSSegmentedControl
                ariaLabel="Сложность по умолчанию"
                value={difficulty}
                onChange={onChangeDifficulty}
                options={[
                  { value: 'basic', label: 'Базовый' },
                  { value: 'hard', label: '+ Знаки' },
                ]}
              />
            </div>
          </IOSListRow>
        </IOSInsetGroup>

        {/* Data Management */}
        <IOSInsetGroup header="Данные и резервная копия">
          <IOSListRow
            onClick={() => setIsIOSheetOpen(true)}
            showChevron
            leadingIcon={
              <span className="flex h-[30px] w-[30px] items-center justify-center rounded-[7px] bg-[#059669] text-white">
                <FileJson className="w-[16px] h-[16px]" />
              </span>
            }
          >
            <span>Импорт и экспорт JSON</span>
          </IOSListRow>
          <IOSListRow
            isLast
            destructive
            onClick={() => setIsResetAlertOpen(true)}
            leadingIcon={
              <span className="flex h-[30px] w-[30px] items-center justify-center rounded-[7px] bg-[#E11D48] text-white">
                <Trash2 className="w-[16px] h-[16px]" />
              </span>
            }
          >
            <span>Сбросить модули к примеру</span>
          </IOSListRow>
        </IOSInsetGroup>
      </div>

      <ImportExportSheet
        isOpen={isIOSheetOpen}
        onClose={() => setIsIOSheetOpen(false)}
        modules={modules}
        onImportModules={onImportModules}
      />

      <IOSAlert
        isOpen={isResetAlertOpen}
        title="Сбросить все модули?"
        message="Пользовательские модули будут удалены, а стандартный модуль восстановлен."
        confirmLabel="Сбросить"
        destructive
        onCancel={() => setIsResetAlertOpen(false)}
        onConfirm={() => {
          onResetAllData();
          setIsResetAlertOpen(false);
        }}
      />
    </div>
  );
};
