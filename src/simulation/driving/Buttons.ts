export const buttons = { KeyW: 1, KeyS: 2, KeyA: 4, KeyD: 8, Space: 16 } as const;
export const keys: Readonly<Record<string, number>> = {...buttons, ArrowLeft: buttons.KeyA, ArrowRight: buttons.KeyD};
