import { useState } from 'react';
import { resolveAssetUrl } from '../utils/assets';

const SIZE_CLASSES = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-7 w-7 text-xs',
  md: 'h-8 w-8 text-xs',
  lg: 'h-10 w-10 text-sm',
  xl: 'h-16 w-16 text-lg',
};

function getInitials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function Avatar({ user, size = 'md', className = '' }) {
  const [imgFailed, setImgFailed] = useState(false);
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;
  const bg = user?.avatarColor || '#4f46e5';
  const avatarSrc = resolveAssetUrl(user?.avatarUrl);

  if (avatarSrc && !imgFailed) {
    return (
      <img
        src={avatarSrc}
        alt={user?.name || 'User avatar'}
        title={user?.name || user?.email || 'User'}
        onError={() => setImgFailed(true)}
        className={`inline-block shrink-0 rounded-full object-cover ring-2 ring-white select-none ${sizeClass} ${className}`}
      />
    );
  }

  return (
    <span
      title={user?.name || user?.email || 'User'}
      style={{ backgroundColor: bg }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-white select-none ${sizeClass} ${className}`}
    >
      {getInitials(user?.name || user?.email)}
    </span>
  );
}
