import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

/** Pill button. Primary is Signal Orange with near-black text. */
export function Button({ variant = 'primary', className = '', ...props }: ButtonProps) {
  return <button type="button" className={`panoq-button panoq-button--${variant} ${className}`.trim()} {...props} />;
}
