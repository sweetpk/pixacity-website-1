/**
 * ============================================================================
 * FILE: src/components/ui/LaunchModal.jsx
 * ROLE: Accessible Room-Entry Modal Dialog
 * ============================================================================
 * Opens when clicking "Enter Pixacity" while the standalone app route is being
 * connected. Supports Escape-to-close, backdrop click, Tab focus trapping,
 * and automatic focus restoration back to the triggering element.
 * ============================================================================
 */

import React, { useEffect, useRef, useState } from 'react';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function LaunchModal({ isOpen, onClose }) {
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);
  const previousFocusRef = useRef(null);
  const [roomCode, setRoomCode] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    if (!isOpen) return undefined;

    previousFocusRef.current = document.activeElement;
    setRoomCode('');
    setStatusMessage('');

    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 0);

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll(FOCUSABLE_SELECTOR)
        );
        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCreateRoom = () => {
    setStatusMessage(
      'Private room creation will launch directly into the 3D Hangout Space once the live app is connected.'
    );
  };

  const handleJoinSubmit = (e) => {
    e.preventDefault();
    const cleaned = roomCode.trim().toUpperCase();
    if (!cleaned) {
      setStatusMessage('Enter a room code to join a friend’s space.');
      return;
    }
    setStatusMessage(
      `Room "${cleaned}" is queued — live multiplayer room joining will open here once the app is connected.`
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#07264d]/60 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="launch-modal-title"
        aria-describedby="launch-modal-desc"
        className="w-full max-w-md bg-white cel-card rounded-3xl p-6 sm:p-7 relative text-[#111111]"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="launch-modal-title"
              className="font-['Outfit'] text-2xl font-extrabold tracking-tight"
            >
              Enter Pixacity
            </h2>
            <p id="launch-modal-desc" className="mt-1 text-sm font-medium text-[#333333]">
              Start a private 3D room or join friends with a code.
            </p>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="min-h-[44px] min-w-[44px] -mt-1 -mr-1 inline-flex items-center justify-center rounded-full border-2 border-[#111111] bg-[#f4f9ff] hover:bg-[#e2f2ff] font-extrabold text-lg cursor-pointer shrink-0"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        <div className="mt-6 flex flex-col gap-4">
          <button
            type="button"
            onClick={handleCreateRoom}
            className="cel-btn w-full min-h-[48px] px-5 py-3 rounded-full bg-[#ffd500] hover:bg-[#ffdf38] text-[#111111] font-extrabold text-base cursor-pointer"
          >
            Create a Private Room
          </button>

          <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-wider text-[#444444]">
            <span className="h-[2px] flex-1 bg-[#111111]/15" aria-hidden="true" />
            <span>or</span>
            <span className="h-[2px] flex-1 bg-[#111111]/15" aria-hidden="true" />
          </div>

          <form onSubmit={handleJoinSubmit} className="flex flex-col gap-2">
            <label htmlFor="room-code-input" className="text-xs font-extrabold uppercase tracking-wider text-[#222222]">
              Join with Room Code
            </label>
            <div className="flex gap-2">
              <input
                id="room-code-input"
                type="text"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value)}
                placeholder="e.g. SUNNY-42"
                maxLength={24}
                autoComplete="off"
                className="min-h-[44px] flex-1 min-w-0 px-4 py-2 rounded-full border-[2.5px] border-[#111111] bg-[#f7fbff] text-sm font-bold text-[#111111] placeholder:text-[#666666]"
              />
              <button
                type="submit"
                className="cel-btn min-h-[44px] px-5 py-2 rounded-full bg-white hover:bg-[#f4f9ff] text-[#111111] font-extrabold text-sm cursor-pointer shrink-0"
              >
                Join
              </button>
            </div>
          </form>

          {statusMessage ? (
            <p
              role="status"
              aria-live="polite"
              className="mt-1 px-4 py-3 rounded-2xl bg-[#eaf5ff] border-2 border-[#111111] text-xs sm:text-sm font-semibold text-[#111111]"
            >
              {statusMessage}
            </p>
          ) : (
            <p className="text-xs font-medium text-[#444444]">
              The live 3D room engine is being wired up next — this entry dialog will link straight into your room.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
