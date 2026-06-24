'use client';

import type { RefObject } from 'react';
import type { ContractTemplateEditorHandle } from '@/components/contracts/ContractTemplateEditor';
import { COMODATO_TEMPLATE_VARIABLES } from '@/lib/comodato-api';

type ComodatoVariablesHelperProps = {
  editorRef: RefObject<ContractTemplateEditorHandle | null>;
};

export default function ComodatoVariablesHelper({
  editorRef,
}: ComodatoVariablesHelperProps) {
  const insert = (variable: string) => {
    editorRef.current?.insertVariable(variable);
  };

  return (
    <div className="bg-white dark:bg-[#111111] border border-gray-200 dark:border-gray-800 rounded-xl p-4 h-full">
      <h3 className="text-sm font-semibold mb-2">Variaveis disponiveis</h3>
      <p className="text-xs text-gray-500 mb-4">Clique para inserir no editor</p>

      <div className="space-y-4 max-h-[520px] overflow-y-auto pr-1">
        {COMODATO_TEMPLATE_VARIABLES.map((group) => (
          <div key={group.group}>
            <p className="text-xs font-medium text-gray-500 mb-1">{group.group}</p>
            {'note' in group && group.note && (
              <p className="text-xs text-amber-700 dark:text-amber-400 mb-2 leading-relaxed">
                {group.note}
              </p>
            )}
            <div className="flex flex-wrap gap-1">
              {group.vars.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => insert(v)}
                  className="px-1.5 py-0.5 text-[10px] border border-gray-200 dark:border-gray-700 rounded font-mono hover:bg-gray-50 dark:hover:bg-gray-800"
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
