import React from 'react';

/**
 * Cross-Platform Shared UI Primitive Layer (React Native Web Contract)
 * Designed so business feature modules use portable View / Text / Pressable primitives
 * compatible with future React Native (Android/iOS) sharing while leveraging Tailwind on Web.
 */

export interface ViewProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
}

export const View: React.FC<ViewProps> = ({ className = '', children, ...rest }) => (
  <div className={className} {...rest}>
    {children}
  </div>
);

export interface TextProps extends React.HTMLAttributes<HTMLSpanElement> {
  numberOfLines?: number;
  children?: React.ReactNode;
}

export const Text: React.FC<TextProps> = ({ className = '', numberOfLines, children, ...rest }) => {
  const clampClass = numberOfLines === 1 ? 'truncate' : numberOfLines === 2 ? 'line-clamp-2' : '';
  return (
    <span className={`${clampClass} ${className}`.trim()} {...rest}>
      {children}
    </span>
  );
};

export interface PressableProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  onPress?: () => void;
  children?: React.ReactNode;
}

export const Pressable: React.FC<PressableProps> = ({
  onPress,
  onClick,
  type = 'button',
  className = '',
  children,
  ...rest
}) => (
  <button
    type={type}
    onClick={(e) => {
      onClick?.(e);
      onPress?.();
    }}
    className={`cursor-pointer select-none transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/60 disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
    {...rest}
  >
    {children}
  </button>
);
