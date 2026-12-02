import { Toast as RadixToast } from 'radix-ui';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

export type ToastOptions = {
  /** Ação única, como "Desfazer" (PRD §8.1, item 8). */
  action?: { label: string; onClick: () => void };
  /** Tempo na tela em ms. Padrão: 5000; com ação, 8000. */
  duration?: number;
};
type ToastItem = ToastOptions & { id: number; message: string };
type ShowToast = (message: string, options?: ToastOptions) => void;

const ToastContext = createContext<ShowToast | null>(null);

/** Envolve o app uma vez. F8 leva o foco à região de avisos; Esc fecha o aviso em foco. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const show = useCallback<ShowToast>((message, options) => {
    setItems((current) => [...current, { ...options, id: Date.now() + Math.random(), message }]);
  }, []);
  const remove = (id: number) => setItems((current) => current.filter((item) => item.id !== id));

  return (
    <ToastContext value={show}>
      <RadixToast.Provider label="Aviso" swipeDirection="down">
        {children}
        {items.map((item) => (
          <RadixToast.Root
            key={item.id}
            className="ui-toast"
            duration={item.duration ?? (item.action ? 8000 : 5000)}
            onOpenChange={(open) => !open && remove(item.id)}
          >
            <RadixToast.Title className="ui-toast-title">{item.message}</RadixToast.Title>
            {item.action && (
              <RadixToast.Action
                className="ui-button"
                data-variant="ghost"
                altText={item.action.label}
                onClick={item.action.onClick}
              >
                {item.action.label}
              </RadixToast.Action>
            )}
          </RadixToast.Root>
        ))}
        <RadixToast.Viewport className="ui-toast-viewport" label="Avisos ({hotkey})" />
      </RadixToast.Provider>
    </ToastContext>
  );
}

export function useToast(): ShowToast {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast precisa de um ToastProvider acima.');
  return show;
}
