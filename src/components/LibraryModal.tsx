import React from 'react';
import { FormulaModule } from '../types/formula';
import {
  LibraryCatalogPanel,
  LibrarySessionState,
} from './LibraryCatalogPanel';
import { ResponsiveModal } from './ResponsiveModal';

interface LibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  localModules: FormulaModule[];
  library: LibrarySessionState;
  onImportModules: (imported: FormulaModule[]) => void;
}

export const LibraryModal: React.FC<LibraryModalProps> = ({
  isOpen,
  onClose,
  localModules,
  library,
  onImportModules,
}) => {
  return (
    <ResponsiveModal
      isOpen={isOpen}
      onClose={onClose}
      title="Библиотека модулей"
      maxWidthClass="md:max-w-[640px]"
      panelHeightClass="h-[min(640px,calc(100dvh-var(--safe-top)-16px))] md:h-[min(620px,84dvh)]"
      testId="library-modal"
    >
      <div className="h-full flex flex-col">
        <LibraryCatalogPanel
          isActive={isOpen}
          localModules={localModules}
          library={library}
          onImportModules={onImportModules}
        />
      </div>
    </ResponsiveModal>
  );
};
