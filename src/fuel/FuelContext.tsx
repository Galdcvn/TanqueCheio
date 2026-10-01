import { createContext, useContext, type ReactNode } from 'react';

import { useFuel as useFuelState } from './useFuel';

type FuelContextValue = ReturnType<typeof useFuelState>;

const FuelContext = createContext<FuelContextValue | null>(null);

/**
 * Compartilha UM estado de combustao para as telas.
 *
 * Antes, cada tela chamava `useFuel()` e cada uma tinha seu proprio intervalo
 * de 5s, seu proprio replay e seu proprio reload: o painel e a calibracao
 * podiam mostrar numeros diferentes por alguns segundos. O estado de
 * combustao e singular, entao ele mora aqui.
 */
export function FuelProvider({ children }: { children: ReactNode }) {
  const value = useFuelState();
  return <FuelContext.Provider value={value}>{children}</FuelContext.Provider>;
}

export function useFuel(): FuelContextValue {
  const value = useContext(FuelContext);
  if (!value) throw new Error('useFuel precisa estar dentro de <FuelProvider>');
  return value;
}
