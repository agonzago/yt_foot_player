/**
 * DOM rendering, room-readable HUD, interactive timeline scrubber,
 * collapsible drawers/modals, and visual pedal flash feedback.
 */

import { ACTION_LIST, getSwitchDisplayAction } from './presets.js';
import { formatTime, LOOP_STATES, getRecentVideos } from './state.js';
import { formatMidiBinding, formatMidiMessage } from './midi.js';
import { formatKeyBinding } from './keyboard.js';
import { PLAYER_STATES, getYouTubeThumbnailUrl } from './youtube.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export class UIController {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.activeDrawer = null; // 'pedal' | 'library' | 'help' | null
    this.learningTarget = null; // { switchId, mode: 'midi' | 'key' } | null
    this.flashTimers = new Map();
    this.isScrubbing = false;
    this.selectLoopMode = false;
    this.timelineDragMode = null; // 'scrub' | 'select-loop' | 'marker-a' | 'marker-b'
    this.dragStartRatio = 0;
    this.dragCurrentRatio = 0;
    this._lastRenderedSwitchesKey = '';
    this._lastRenderedLibraryKey = '';
    this.recentPopoverOpen = false;
    this.recentFilterQuery = '';
    this._lastStateForRecents = null;

    this.el = this._collectElements();
    this._bindStaticEvents();
  }

  _collectElements() {
    const byId = (id) => document.getElementById(id);
    return {
      loadForm: byId('load-form'),
      urlInput: byId('url-input'),
      btnRecentMenu: byId('btn-recent-menu'),
      recentCountBadge: byId('recent-count-badge'),
      recentPopover: byId('recent-popover'),
      recentFilterInput: byId('recent-filter-input'),
      recentPopoverList: byId('recent-popover-list'),
      recentVideosSection: byId('recent-videos-section'),
      recentStripCount: byId('recent-strip-count'),
      recentVideosStrip: byId('recent-videos-strip'),
      btnRecentOpenLibrary: byId('btn-recent-open-library'),
      topLayoutSelect: byId('top-layout-select'),
      btnFocusLock: byId('btn-focus-lock'),
      midiStatusPill: byId('midi-status-pill'),
      midiStatusText: byId('midi-status-text'),
      btnOpenPedal: byId('btn-open-pedal'),
      btnOpenLibrary: byId('btn-open-library'),
      btnOpenHelp: byId('btn-open-help'),

      focusTrapBanner: byId('focus-trap-banner'),
      btnReturnFocus: byId('btn-return-focus'),
      btnEnableLockBanner: byId('btn-enable-lock-banner'),

      videoEmptyOverlay: byId('video-empty-overlay'),
      btnEmptyPedal: byId('btn-empty-pedal'),
      btnEmptyHelp: byId('btn-empty-help'),
      focusLockShield: byId('focus-lock-shield'),
      videoErrorOverlay: byId('video-error-overlay'),
      videoErrorMessage: byId('video-error-message'),
      videoErrorYtLink: byId('video-error-yt-link'),
      btnDismissError: byId('btn-dismiss-error'),

      bigPlayBadge: byId('big-play-badge'),
      bigPlayIcon: byId('big-play-icon'),
      bigPlayLabel: byId('big-play-label'),
      timeCurrent: byId('time-current'),
      timeDuration: byId('time-duration'),
      videoTitleDisplay: byId('video-title-display'),
      speedReadout: byId('speed-readout'),
      speedPills: byId('speed-pills'),
      loopReadout: byId('loop-readout'),

      timelineTrack: byId('timeline-track'),
      timelineProgress: byId('timeline-progress'),
      timelineLoopSpan: byId('timeline-loop-span'),
      timelineDragPreview: byId('timeline-drag-preview'),
      timelineSelectHint: byId('timeline-select-hint'),
      timelineMarkerA: byId('timeline-marker-a'),
      timelineMarkerB: byId('timeline-marker-b'),
      timelinePlayhead: byId('timeline-playhead'),

      btnRewind: byId('btn-rewind'),
      btnPlayPause: byId('btn-play-pause'),
      btnForward: byId('btn-forward'),
      btnRestart: byId('btn-restart'),
      stepSelect: byId('step-select'),
      btnLoopStep: byId('btn-loop-step'),
      btnSelectLoop: byId('btn-select-loop'),
      btnLoopClear: byId('btn-loop-clear'),
      btnNudgeABack: byId('btn-nudge-a-back'),
      btnNudgeAFwd: byId('btn-nudge-a-fwd'),
      btnNudgeBBack: byId('btn-nudge-b-back'),
      btnNudgeBFwd: byId('btn-nudge-b-fwd'),
      btnQuickSaveRiff: byId('btn-quick-save-riff'),
      toggleRestartA: byId('toggle-restart-a'),
      togglePreroll: byId('toggle-preroll'),

      pedalHud: byId('pedal-hud'),
      toastContainer: byId('toast-container'),
      drawerBackdrop: byId('drawer-backdrop'),
      drawerPedal: byId('drawer-pedal'),
      drawerLibrary: byId('drawer-library'),
      modalHelp: byId('modal-help'),

      // Pedal Setup drawer
      inputModeSelect: byId('input-mode-select'),
      midiCapabilityNote: byId('midi-capability-note'),
      midiDeviceSelect: byId('midi-device-select'),
      btnMidiReconnect: byId('btn-midi-reconnect'),
      midiDebounceInput: byId('midi-debounce-input'),
      midiCcDefaultSelect: byId('midi-cc-default-select'),
      drawerLayoutSelect: byId('drawer-layout-select'),
      hardwarePresetSelect: byId('hardware-preset-select'),
      btnApplyHwPreset: byId('btn-apply-hw-preset'),
      btnAddSwitch: byId('btn-add-switch'),
      learnBanner: byId('learn-banner'),
      learnBannerText: byId('learn-banner-text'),
      btnCancelLearn: byId('btn-cancel-learn'),
      switchEditorList: byId('switch-editor-list'),
      prerollSecondsInput: byId('preroll-seconds-input'),
      speedCycleInput: byId('speed-cycle-input'),
      btnClearMonitor: byId('btn-clear-monitor'),
      midiMonitorLog: byId('midi-monitor-log'),

      // Library drawer
      libraryCurrentEmpty: byId('library-current-empty'),
      libraryCurrentPanel: byId('library-current-panel'),
      videoTitleInput: byId('video-title-input'),
      btnSaveTitle: byId('btn-save-title'),
      saveRiffForm: byId('save-riff-form'),
      riffLabelInput: byId('riff-label-input'),
      btnPrevRiff: byId('btn-prev-riff'),
      btnNextRiff: byId('btn-next-riff'),
      currentRiffsList: byId('current-riffs-list'),
      savedVideosList: byId('saved-videos-list'),
      btnExportJson: byId('btn-export-json'),
      inputImportJson: byId('input-import-json'),
    };
  }

  _bindStaticEvents() {
    const { el, callbacks } = this;

    // URL load form
    el.loadForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.setRecentPopoverOpen(false);
      callbacks.onLoadUrl?.(el.urlInput.value);
    });

    // Recent videos quick popover & bottom strip
    el.btnRecentMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setRecentPopoverOpen(!this.recentPopoverOpen);
    });

    el.recentFilterInput.addEventListener('input', () => {
      this.recentFilterQuery = el.recentFilterInput.value.trim().toLowerCase();
      if (this._lastStateForRecents) {
        this._renderRecentPopoverList(this._lastStateForRecents);
      }
    });

    document.addEventListener('click', (e) => {
      if (!this.recentPopoverOpen) return;
      if (
        !el.recentPopover.contains(e.target) &&
        !el.btnRecentMenu.contains(e.target)
      ) {
        this.setRecentPopoverOpen(false);
      }
    });

    const handleRecentContainerClick = (e, closePopover) => {
      const delBtn = e.target.closest('[data-delete-video]');
      if (delBtn) {
        e.stopPropagation();
        callbacks.onDeleteVideo?.(delBtn.dataset.deleteVideo);
        return;
      }
      const card = e.target.closest('[data-load-video]');
      if (card) {
        callbacks.onLoadSavedVideo?.(card.dataset.loadVideo);
        if (closePopover) this.setRecentPopoverOpen(false);
      }
    };

    el.recentPopoverList.addEventListener('click', (e) => handleRecentContainerClick(e, true));
    el.recentVideosStrip.addEventListener('click', (e) => handleRecentContainerClick(e, false));
    el.btnRecentOpenLibrary.addEventListener('click', () => this.openDrawer('library'));

    // Top controls
    el.topLayoutSelect.addEventListener('change', () => {
      callbacks.onLayoutPresetChange?.(el.topLayoutSelect.value);
    });
    el.drawerLayoutSelect.addEventListener('change', () => {
      callbacks.onLayoutPresetChange?.(el.drawerLayoutSelect.value);
    });

    el.btnFocusLock.addEventListener('click', () => {
      callbacks.onToggleFocusLock?.();
    });
    el.focusLockShield.addEventListener('click', () => {
      callbacks.onAction?.('PLAY_PAUSE');
    });

    el.btnReturnFocus.addEventListener('click', () => {
      callbacks.onReturnFocus?.();
    });
    el.btnEnableLockBanner.addEventListener('click', () => {
      callbacks.onEnableFocusLock?.();
    });

    // Drawer openers/closers
    el.midiStatusPill.addEventListener('click', () => this.openDrawer('pedal'));
    el.btnOpenPedal.addEventListener('click', () => this.openDrawer('pedal'));
    el.btnEmptyPedal.addEventListener('click', () => this.openDrawer('pedal'));
    el.btnOpenLibrary.addEventListener('click', () => this.openDrawer('library'));
    el.btnOpenHelp.addEventListener('click', () => this.openDrawer('help'));
    el.btnEmptyHelp.addEventListener('click', () => this.openDrawer('help'));
    el.drawerBackdrop.addEventListener('click', () => this.closeDrawers());

    document.querySelectorAll('[data-close-drawer]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeDrawers());
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.recentPopoverOpen) {
          this.setRecentPopoverOpen(false);
          return;
        }
        if (this.selectLoopMode) {
          this.setSelectLoopMode(false);
          return;
        }
        if (this.activeDrawer && !this.learningTarget) {
          this.closeDrawers();
        }
      }
    });

    el.btnDismissError.addEventListener('click', () => {
      callbacks.onDismissError?.();
    });

    // Main transport & loop controls
    el.bigPlayBadge.addEventListener('click', () => callbacks.onAction?.('PLAY_PAUSE'));
    el.btnPlayPause.addEventListener('click', () => callbacks.onAction?.('PLAY_PAUSE'));
    el.btnRewind.addEventListener('click', () => callbacks.onAction?.('REWIND'));
    el.btnForward.addEventListener('click', () => callbacks.onAction?.('FORWARD'));
    el.btnRestart.addEventListener('click', () => callbacks.onAction?.('RESTART'));
    el.loopReadout.addEventListener('click', () => callbacks.onAction?.('LOOP_STEP'));
    el.btnLoopStep.addEventListener('click', () => callbacks.onAction?.('LOOP_STEP'));
    el.btnSelectLoop.addEventListener('click', () => {
      this.setSelectLoopMode(!this.selectLoopMode);
    });
    el.btnLoopClear.addEventListener('click', () => callbacks.onAction?.('LOOP_CLEAR'));
    el.btnNudgeABack.addEventListener('click', () => callbacks.onAction?.('NUDGE_A_BACK'));
    el.btnNudgeAFwd.addEventListener('click', () => callbacks.onAction?.('NUDGE_A_FWD'));
    el.btnNudgeBBack.addEventListener('click', () => callbacks.onAction?.('NUDGE_B_BACK'));
    el.btnNudgeBFwd.addEventListener('click', () => callbacks.onAction?.('NUDGE_B_FWD'));

    el.btnQuickSaveRiff.addEventListener('click', () => {
      this.openDrawer('library');
      setTimeout(() => el.riffLabelInput?.focus(), 40);
    });

    el.stepSelect.addEventListener('change', () => {
      callbacks.onUpdateSettings?.({ stepSeconds: Number(el.stepSelect.value) });
    });
    el.toggleRestartA.addEventListener('change', () => {
      callbacks.onUpdateSettings?.({ restartToLoopA: el.toggleRestartA.checked });
    });
    el.togglePreroll.addEventListener('change', () => {
      callbacks.onUpdateSettings?.({ preRollEnabled: el.togglePreroll.checked });
    });

    // Quick speed pills (delegated)
    el.speedPills.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-speed]');
      if (!btn) return;
      const rate = Number(btn.dataset.speed);
      if (Number.isFinite(rate)) {
        callbacks.onSetSpeed?.(rate);
      }
    });

    // Timeline scrubber, drag-to-select loop, and draggable A/B markers
    const ratioFromClientX = (clientX) => {
      const rect = el.timelineTrack.getBoundingClientRect();
      if (rect.width <= 0) return 0;
      return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    };

    const updateDragPreview = (startRatio, endRatio) => {
      const leftPct = Math.min(startRatio, endRatio) * 100;
      const widthPct = Math.abs(endRatio - startRatio) * 100;
      el.timelineDragPreview.hidden = false;
      el.timelineDragPreview.style.left = `${leftPct}%`;
      el.timelineDragPreview.style.width = `${Math.max(0.4, widthPct)}%`;
    };

    const tryCapturePointer = (pointerId) => {
      if (typeof pointerId !== 'number') return;
      try {
        el.timelineTrack.setPointerCapture?.(pointerId);
      } catch {
        // Ignore when pointer capture is unavailable (e.g. synthetic events)
      }
    };

    el.timelineMarkerA.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.timelineDragMode = 'marker-a';
      el.timelineMarkerA.classList.add('is-dragging');
      tryCapturePointer(e.pointerId);
    });

    el.timelineMarkerB.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.timelineDragMode = 'marker-b';
      el.timelineMarkerB.classList.add('is-dragging');
      tryCapturePointer(e.pointerId);
    });

    el.timelineTrack.addEventListener('pointerdown', (e) => {
      const ratio = ratioFromClientX(e.clientX);
      tryCapturePointer(e.pointerId);

      if (this.selectLoopMode || e.shiftKey) {
        this.timelineDragMode = 'select-loop';
        this.dragStartRatio = ratio;
        this.dragCurrentRatio = ratio;
        updateDragPreview(ratio, ratio);
      } else {
        this.timelineDragMode = 'scrub';
        this.isScrubbing = true;
        callbacks.onSeekRatio?.(ratio);
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.timelineDragMode) return;
      const ratio = ratioFromClientX(e.clientX);

      if (this.timelineDragMode === 'scrub') {
        callbacks.onSeekRatio?.(ratio);
      } else if (this.timelineDragMode === 'select-loop') {
        this.dragCurrentRatio = ratio;
        updateDragPreview(this.dragStartRatio, ratio);
      } else if (this.timelineDragMode === 'marker-a') {
        callbacks.onSetLoopARatio?.(ratio);
      } else if (this.timelineDragMode === 'marker-b') {
        callbacks.onSetLoopBRatio?.(ratio);
      }
    });

    const endTimelineDrag = (cancelled = false) => {
      if (!this.timelineDragMode) return;
      const mode = this.timelineDragMode;
      this.timelineDragMode = null;
      this.isScrubbing = false;
      el.timelineMarkerA.classList.remove('is-dragging');
      el.timelineMarkerB.classList.remove('is-dragging');
      el.timelineDragPreview.hidden = true;

      if (mode === 'select-loop') {
        this.setSelectLoopMode(false);
        if (!cancelled) {
          callbacks.onSelectLoopRange?.(this.dragStartRatio, this.dragCurrentRatio);
        }
      }
    };

    window.addEventListener('pointerup', () => endTimelineDrag(false));
    window.addEventListener('pointercancel', () => endTimelineDrag(true));

    // Pedal HUD clicks (delegated)
    el.pedalHud.addEventListener('click', (e) => {
      const tile = e.target.closest('[data-switch-id]');
      if (!tile) return;
      callbacks.onTriggerSwitch?.(tile.dataset.switchId);
    });

    // Pedal Setup Drawer settings
    el.inputModeSelect.addEventListener('change', () => {
      callbacks.onUpdateSettings?.({ inputMode: el.inputModeSelect.value });
    });
    el.midiDeviceSelect.addEventListener('change', () => {
      callbacks.onSelectMidiDevice?.(el.midiDeviceSelect.value);
    });
    el.btnMidiReconnect.addEventListener('click', () => {
      callbacks.onReconnectMidi?.();
    });
    el.midiDebounceInput.addEventListener('change', () => {
      const val = Math.max(0, Math.min(2000, Number(el.midiDebounceInput.value) || 0));
      el.midiDebounceInput.value = String(val);
      callbacks.onUpdateSettings?.({ midiDebounceMs: val });
    });
    el.midiCcDefaultSelect.addEventListener('change', () => {
      callbacks.onUpdateSettings?.({ midiDefaultCcTrigger: el.midiCcDefaultSelect.value });
    });
    el.btnApplyHwPreset.addEventListener('click', () => {
      callbacks.onApplyHardwarePreset?.(el.hardwarePresetSelect.value);
    });
    el.btnAddSwitch.addEventListener('click', () => {
      callbacks.onAddSwitch?.();
    });
    el.btnCancelLearn.addEventListener('click', () => {
      callbacks.onCancelLearn?.();
    });
    el.btnClearMonitor.addEventListener('click', () => {
      callbacks.onClearMidiMonitor?.();
    });
    el.prerollSecondsInput.addEventListener('change', () => {
      const val = Math.max(0, Math.min(10, Number(el.prerollSecondsInput.value) || 0));
      el.prerollSecondsInput.value = String(val);
      callbacks.onUpdateSettings?.({ preRollSeconds: val });
    });
    el.speedCycleInput.addEventListener('change', () => {
      const parsed = el.speedCycleInput.value
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n >= 0.25 && n <= 2.0);
      if (parsed.length > 0) {
        callbacks.onUpdateSettings?.({ speedCycle: parsed });
      }
    });

    // Switch Editor delegated events
    el.switchEditorList.addEventListener('change', (e) => {
      const row = e.target.closest('[data-switch-id]');
      if (!row) return;
      const switchId = row.dataset.switchId;
      if (e.target.matches('[data-role="action-select"]')) {
        callbacks.onSetSwitchAction?.(switchId, e.target.value);
      } else if (e.target.matches('[data-role="cc-trigger-select"]')) {
        callbacks.onSetSwitchCcTrigger?.(switchId, e.target.value);
      }
    });
    el.switchEditorList.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-role]');
      if (!btn) return;
      const row = btn.closest('[data-switch-id]');
      if (!row) return;
      const switchId = row.dataset.switchId;
      const role = btn.dataset.role;

      if (role === 'learn-midi') callbacks.onStartLearnMidi?.(switchId);
      else if (role === 'clear-midi') callbacks.onClearSwitchMidi?.(switchId);
      else if (role === 'learn-key') callbacks.onStartLearnKey?.(switchId);
      else if (role === 'clear-key') callbacks.onClearSwitchKey?.(switchId);
      else if (role === 'remove-switch') callbacks.onRemoveSwitch?.(switchId);
    });

    // Library drawer
    el.btnSaveTitle.addEventListener('click', () => {
      callbacks.onSaveVideoTitle?.(el.videoTitleInput.value);
    });
    el.saveRiffForm.addEventListener('submit', (e) => {
      e.preventDefault();
      callbacks.onSaveBookmark?.(el.riffLabelInput.value);
      el.riffLabelInput.value = '';
    });
    el.btnPrevRiff.addEventListener('click', () => callbacks.onAction?.('PREV_BOOKMARK'));
    el.btnNextRiff.addEventListener('click', () => callbacks.onAction?.('NEXT_BOOKMARK'));

    el.currentRiffsList.addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-delete-bookmark]');
      if (delBtn) {
        callbacks.onDeleteBookmark?.(delBtn.dataset.deleteBookmark);
        return;
      }
      const item = e.target.closest('[data-select-bookmark]');
      if (item) {
        callbacks.onSelectBookmark?.(item.dataset.selectBookmark);
      }
    });

    el.savedVideosList.addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-delete-video]');
      if (delBtn) {
        callbacks.onDeleteVideo?.(delBtn.dataset.deleteVideo);
        return;
      }
      const loadBtn = e.target.closest('[data-load-video]');
      if (loadBtn) {
        callbacks.onLoadSavedVideo?.(loadBtn.dataset.loadVideo);
        this.closeDrawers();
      }
    });

    el.btnExportJson.addEventListener('click', () => {
      callbacks.onExportJson?.();
    });
    el.inputImportJson.addEventListener('change', () => {
      const file = el.inputImportJson.files?.[0];
      if (file) {
        callbacks.onImportJsonFile?.(file);
        el.inputImportJson.value = '';
      }
    });
  }

  openDrawer(name) {
    this.closeDrawers();
    this.activeDrawer = name;
    this.el.drawerBackdrop.hidden = false;
    if (name === 'pedal') this.el.drawerPedal.hidden = false;
    else if (name === 'library') this.el.drawerLibrary.hidden = false;
    else if (name === 'help') this.el.modalHelp.hidden = false;
  }

  closeDrawers() {
    this.activeDrawer = null;
    this.el.drawerBackdrop.hidden = true;
    this.el.drawerPedal.hidden = true;
    this.el.drawerLibrary.hidden = true;
    this.el.modalHelp.hidden = true;
    if (this.learningTarget) {
      this.callbacks.onCancelLearn?.();
    }
  }

  setFocusTrapped(trapped) {
    this.el.focusTrapBanner.hidden = !trapped;
  }

  setSelectLoopMode(enabled) {
    this.selectLoopMode = Boolean(enabled);
    this.el.btnSelectLoop.setAttribute('aria-pressed', String(this.selectLoopMode));
    this.el.timelineTrack.classList.toggle('is-select-mode', this.selectLoopMode);
    this.el.timelineSelectHint.hidden = !this.selectLoopMode;
    if (!this.selectLoopMode) {
      this.el.timelineDragPreview.hidden = true;
    }
  }

  setRecentPopoverOpen(open) {
    const next = Boolean(open);
    this.recentPopoverOpen = next;
    this.el.recentPopover.hidden = !next;
    this.el.btnRecentMenu.setAttribute('aria-expanded', String(next));
    if (!next) {
      this.recentFilterQuery = '';
      this.el.recentFilterInput.value = '';
    } else if (this._lastStateForRecents) {
      this._renderRecentPopoverList(this._lastStateForRecents);
      if (!this.el.recentFilterInput.hidden) {
        setTimeout(() => this.el.recentFilterInput.focus(), 20);
      }
    }
  }

  setLearnState(target, message = '') {
    this.learningTarget = target;
    if (!target) {
      this.el.learnBanner.hidden = true;
    } else {
      this.el.learnBanner.hidden = false;
      this.el.learnBannerText.textContent = message || 'Waiting for pedal or key input…';
    }
    this._lastRenderedSwitchesKey = ''; // Force switch editor button highlight refresh
  }

  flashSwitch(switchId) {
    const tile = this.el.pedalHud.querySelector(`[data-switch-id="${CSS.escape(switchId)}"]`);
    if (!tile) return;

    tile.classList.remove('is-flashing');
    // Trigger reflow to restart animation on rapid taps
    void tile.offsetWidth;
    tile.classList.add('is-flashing');

    if (this.flashTimers.has(switchId)) {
      clearTimeout(this.flashTimers.get(switchId));
    }
    this.flashTimers.set(
      switchId,
      setTimeout(() => {
        tile.classList.remove('is-flashing');
        this.flashTimers.delete(switchId);
      }, 280),
    );
  }

  showToast(message) {
    if (!message) return;
    const node = document.createElement('div');
    node.className = 'toast';
    node.textContent = message;
    this.el.toastContainer.appendChild(node);
    setTimeout(() => {
      node.remove();
    }, 2400);
  }

  renderMidiStatus(midiStatus, settings) {
    const { el } = this;
    const inputMode = settings?.inputMode || 'both';
    const devices = midiStatus?.devices || [];

    // Update top status pill
    el.midiStatusPill.classList.remove(
      'status-pill--midi',
      'status-pill--ready',
      'status-pill--hid',
      'status-pill--neutral',
    );

    if (inputMode === 'keyboard') {
      el.midiStatusPill.classList.add('status-pill--hid');
      el.midiStatusText.textContent = 'Keyboard / HID Mode';
    } else if (!midiStatus.supported) {
      el.midiStatusPill.classList.add('status-pill--hid');
      el.midiStatusText.textContent = 'HID Mode (No Web MIDI)';
    } else if (devices.length > 0) {
      el.midiStatusPill.classList.add('status-pill--midi');
      const label = devices.length === 1 ? devices[0].name : `${devices.length} MIDI Devices`;
      el.midiStatusText.textContent = `MIDI: ${label}`;
    } else {
      el.midiStatusPill.classList.add('status-pill--ready');
      el.midiStatusText.textContent = 'MIDI Ready (No Pedal)';
    }

    // Update capability banner inside Pedal Setup drawer
    el.midiCapabilityNote.className = 'info-banner';
    if (!midiStatus.supported) {
      el.midiCapabilityNote.classList.add('info-banner--warn');
      el.midiCapabilityNote.textContent =
        'Web MIDI is unavailable in this browser (e.g. Safari). Keyboard / Bluetooth HID mode works normally, or switch to Chrome / Brave / Edge / Arc for Web MIDI.';
    } else if (midiStatus.error) {
      el.midiCapabilityNote.classList.add('info-banner--warn');
      el.midiCapabilityNote.textContent = midiStatus.error;
    } else if (devices.length > 0) {
      el.midiCapabilityNote.classList.add('info-banner--ok');
      el.midiCapabilityNote.textContent = `Web MIDI active — detected ${devices.map((d) => d.name).join(', ')}.`;
    } else {
      el.midiCapabilityNote.textContent =
        'Web MIDI is ready. Connect a USB pedal or pair Bluetooth MIDI via macOS Audio MIDI Setup → MIDI Studio → Bluetooth.';
    }

    // Populate MIDI device selector
    const selected = settings?.midiDeviceId || 'all';
    const optionsHtml = [
      `<option value="all">All MIDI Inputs (${devices.length})</option>`,
      ...devices.map(
        (d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)}</option>`,
      ),
    ].join('');
    if (el.midiDeviceSelect.innerHTML !== optionsHtml) {
      el.midiDeviceSelect.innerHTML = optionsHtml;
    }
    el.midiDeviceSelect.value = devices.some((d) => d.id === selected) ? selected : 'all';
  }

  renderMidiMonitor(entries) {
    const { midiMonitorLog } = this.el;
    if (!entries || entries.length === 0) {
      midiMonitorLog.innerHTML =
        '<div class="monitor-empty">Tap a MIDI footswitch to see incoming raw messages here…</div>';
      return;
    }
    midiMonitorLog.innerHTML = entries
      .map((msg) => `<div class="monitor-line">${escapeHtml(formatMidiMessage(msg))}</div>`)
      .join('');
  }

  /**
   * Fast-path UI update for 60ms playback ticks (never rebuilds drawer forms).
   */
  renderPlaybackTick(state) {
    const { el } = this;
    const { playback, loop, video, settings } = state;

    // Video overlays
    el.videoEmptyOverlay.hidden = Boolean(video.id);
    if (video.error) {
      el.videoErrorOverlay.hidden = false;
      el.videoErrorMessage.textContent = video.error;
      el.videoErrorYtLink.href = video.id
        ? `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`
        : 'https://www.youtube.com';
    } else {
      el.videoErrorOverlay.hidden = true;
    }

    // Focus lock shield & toggle button
    const lockActive = Boolean(settings.focusLock);
    el.btnFocusLock.setAttribute('aria-pressed', String(lockActive));
    el.btnFocusLock.querySelector('.btn-icon').textContent = lockActive ? '🔒' : '🔓';
    el.focusLockShield.hidden = !lockActive || !video.id;

    // Big play state badge
    const pState = playback.playerState;
    el.bigPlayBadge.classList.remove(
      'play-state-badge--playing',
      'play-state-badge--paused',
      'play-state-badge--buffering',
      'play-state-badge--idle',
    );
    if (pState === PLAYER_STATES.PLAYING) {
      el.bigPlayBadge.classList.add('play-state-badge--playing');
      el.bigPlayIcon.textContent = '❚❚';
      el.bigPlayLabel.textContent = 'PLAYING';
    } else if (pState === PLAYER_STATES.BUFFERING) {
      el.bigPlayBadge.classList.add('play-state-badge--buffering');
      el.bigPlayIcon.textContent = '◌';
      el.bigPlayLabel.textContent = 'BUFFERING';
    } else if (pState === PLAYER_STATES.PAUSED || pState === PLAYER_STATES.ENDED) {
      el.bigPlayBadge.classList.add('play-state-badge--paused');
      el.bigPlayIcon.textContent = '▶';
      el.bigPlayLabel.textContent = pState === PLAYER_STATES.ENDED ? 'ENDED' : 'PAUSED';
    } else {
      el.bigPlayBadge.classList.add('play-state-badge--idle');
      el.bigPlayIcon.textContent = '▶';
      el.bigPlayLabel.textContent = video.id ? 'READY' : 'IDLE';
    }

    // Large timestamp & title
    el.timeCurrent.textContent = formatTime(playback.currentTime);
    el.timeDuration.textContent = formatTime(playback.duration);
    el.videoTitleDisplay.textContent = video.id
      ? (video.title || `Video: ${video.id}`)
      : 'No video loaded';

    // Speed display & active quick pill
    const pct = Math.round(playback.speed * 100);
    el.speedReadout.textContent = `${pct}%`;
    el.speedPills.querySelectorAll('[data-speed]').forEach((btn) => {
      const r = Number(btn.dataset.speed);
      btn.classList.toggle('is-active', Math.abs(r - playback.speed) < 0.01);
    });

    // Loop status readout
    el.loopReadout.classList.remove(
      'loop-readout--idle',
      'loop-readout--a-set',
      'loop-readout--looping',
    );
    el.btnLoopStep.classList.remove('is-aset', 'is-looping');

    if (loop.state === LOOP_STATES.A_SET && typeof loop.a === 'number') {
      el.loopReadout.classList.add('loop-readout--a-set');
      el.loopReadout.textContent = `A SET ${formatTime(loop.a, { decimals: true })}`;
      el.btnLoopStep.textContent = 'Set B (Loop)';
      el.btnLoopStep.classList.add('is-aset');
    } else if (loop.state === LOOP_STATES.LOOPING && typeof loop.a === 'number' && typeof loop.b === 'number') {
      el.loopReadout.classList.add('loop-readout--looping');
      el.loopReadout.textContent = `LOOP ${formatTime(loop.a, { decimals: true })} → ${formatTime(loop.b, { decimals: true })}`;
      el.btnLoopStep.textContent = 'Clear Loop';
      el.btnLoopStep.classList.add('is-looping');
    } else {
      el.loopReadout.classList.add('loop-readout--idle');
      el.loopReadout.textContent = 'IDLE';
      el.btnLoopStep.textContent = 'Set A';
    }

    // Loop & transport button labels/enabled states
    el.btnRewind.textContent = `-${settings.stepSeconds}s`;
    el.btnForward.textContent = `+${settings.stepSeconds}s`;
    el.btnRestart.textContent =
      settings.restartToLoopA && loop.a !== null ? 'Jump → A' : 'Restart';

    const hasA = typeof loop.a === 'number';
    const hasB = typeof loop.b === 'number';
    el.btnLoopClear.disabled = loop.state === LOOP_STATES.IDLE;
    el.btnNudgeABack.disabled = !hasA;
    el.btnNudgeAFwd.disabled = !hasA;
    el.btnNudgeBBack.disabled = !hasB;
    el.btnNudgeBFwd.disabled = !hasB;
    el.btnQuickSaveRiff.disabled = !(video.id && loop.state === LOOP_STATES.LOOPING);

    // Timeline geometry
    const dur = playback.duration;
    const pctPos = dur > 0 ? Math.max(0, Math.min(100, (playback.currentTime / dur) * 100)) : 0;
    el.timelineProgress.style.width = `${pctPos}%`;
    el.timelinePlayhead.style.left = `${pctPos}%`;
    el.timelineTrack.setAttribute('aria-valuenow', String(Math.round(pctPos)));

    if (dur > 0 && hasA) {
      const aPct = Math.max(0, Math.min(100, (loop.a / dur) * 100));
      el.timelineMarkerA.hidden = false;
      el.timelineMarkerA.style.left = `${aPct}%`;

      if (hasB) {
        const bPct = Math.max(aPct, Math.min(100, (loop.b / dur) * 100));
        el.timelineMarkerB.hidden = false;
        el.timelineMarkerB.style.left = `${bPct}%`;
        el.timelineLoopSpan.hidden = false;
        el.timelineLoopSpan.style.left = `${aPct}%`;
        el.timelineLoopSpan.style.width = `${Math.max(0.5, bPct - aPct)}%`;
      } else {
        el.timelineMarkerB.hidden = true;
        el.timelineLoopSpan.hidden = true;
      }
    } else {
      el.timelineMarkerA.hidden = true;
      el.timelineMarkerB.hidden = true;
      el.timelineLoopSpan.hidden = true;
    }

    // Update dynamic action labels inside Pedal HUD without destroying flash state
    this._updatePedalHudLabels(state);
  }

  /**
   * Full state render for settings, switches, HUD tiles, and Library drawer.
   */
  renderFull(state) {
    this.renderPlaybackTick(state);

    const { el } = this;
    const { settings } = state;

    // Sync selectors & checkboxes
    el.topLayoutSelect.value = settings.layoutPreset;
    el.drawerLayoutSelect.value = settings.layoutPreset;
    el.stepSelect.value = String(settings.stepSeconds);
    el.toggleRestartA.checked = Boolean(settings.restartToLoopA);
    el.togglePreroll.checked = Boolean(settings.preRollEnabled);
    el.inputModeSelect.value = settings.inputMode;
    el.midiCcDefaultSelect.value = settings.midiDefaultCcTrigger;

    if (document.activeElement !== el.midiDebounceInput) {
      el.midiDebounceInput.value = String(settings.midiDebounceMs);
    }
    if (document.activeElement !== el.prerollSecondsInput) {
      el.prerollSecondsInput.value = String(settings.preRollSeconds);
    }
    if (document.activeElement !== el.speedCycleInput) {
      el.speedCycleInput.value = settings.speedCycle.join(', ');
    }

    this._renderSpeedPills(state);
    this._renderPedalHud(state);
    this._renderSwitchEditor(state);
    this._renderLibrary(state);
  }

  _renderSpeedPills(state) {
    const cycle = state.settings.speedCycle;
    const html = cycle
      .map((rate) => {
        const active = Math.abs(rate - state.playback.speed) < 0.01 ? ' is-active' : '';
        return `<button type="button" class="speed-pill${active}" data-speed="${rate}">${Math.round(rate * 100)}%</button>`;
      })
      .join('');
    if (this.el.speedPills.dataset.key !== cycle.join(',')) {
      this.el.speedPills.dataset.key = cycle.join(',');
      this.el.speedPills.innerHTML = html;
    }
  }

  _renderPedalHud(state) {
    const key = JSON.stringify(
      state.switches.map((sw) => [sw.id, sw.label, sw.midi, sw.key]),
    );
    if (this.el.pedalHud.dataset.key !== key) {
      this.el.pedalHud.dataset.key = key;
      this.el.pedalHud.innerHTML = state.switches
        .map((sw) => {
          const midiText = sw.midi ? formatMidiBinding(sw.midi) : 'No MIDI';
          const keyText = sw.key ? `Key ${formatKeyBinding(sw.key)}` : 'No Key';
          return `
            <button type="button" class="pedal-tile" data-switch-id="${escapeHtml(sw.id)}">
              <div class="pedal-tile-top">
                <span class="pedal-badge">${escapeHtml(sw.label)}</span>
                <span class="pedal-led" aria-hidden="true"></span>
              </div>
              <div class="pedal-action-label" data-role="hud-action"></div>
              <div class="pedal-binding-sub">${escapeHtml(midiText)} · ${escapeHtml(keyText)}</div>
            </button>
          `;
        })
        .join('');
    }
    this._updatePedalHudLabels(state);
  }

  _updatePedalHudLabels(state) {
    for (const sw of state.switches) {
      const tile = this.el.pedalHud.querySelector(`[data-switch-id="${CSS.escape(sw.id)}"]`);
      if (!tile) continue;
      const labelEl = tile.querySelector('[data-role="hud-action"]');
      if (labelEl) {
        const nextText = getSwitchDisplayAction(sw.action, state);
        if (labelEl.textContent !== nextText) {
          labelEl.textContent = nextText;
        }
      }
    }
  }

  _renderSwitchEditor(state) {
    const key = JSON.stringify([state.switches, this.learningTarget]);
    if (this._lastRenderedSwitchesKey === key) return;
    this._lastRenderedSwitchesKey = key;

    const actionOptions = ACTION_LIST.map(
      (a) => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.label)}</option>`,
    ).join('');

    this.el.switchEditorList.innerHTML = state.switches
      .map((sw) => {
        const learningMidi =
          this.learningTarget?.switchId === sw.id && this.learningTarget?.mode === 'midi';
        const learningKey =
          this.learningTarget?.switchId === sw.id && this.learningTarget?.mode === 'key';
        const showCcTrigger = sw.midi?.type === 'cc';

        return `
          <div class="switch-row" data-switch-id="${escapeHtml(sw.id)}">
            <div class="switch-row-head">
              <span class="pedal-badge">${escapeHtml(sw.label)}</span>
              <select class="select-input select-input--sm" data-role="action-select" aria-label="Action for switch ${escapeHtml(sw.label)}">
                ${actionOptions.replace(
                  `value="${escapeHtml(sw.action)}"`,
                  `value="${escapeHtml(sw.action)}" selected`,
                )}
              </select>
              ${
                state.switches.length > 1
                  ? `<button type="button" class="btn btn-danger btn-sm" data-role="remove-switch" title="Remove switch">✕</button>`
                  : ''
              }
            </div>

            <div class="switch-bindings-grid">
              <div class="binding-box">
                <span class="binding-box-label">MIDI Trigger</span>
                <span class="binding-box-val">${escapeHtml(formatMidiBinding(sw.midi))}</span>
                ${
                  showCcTrigger
                    ? `
                  <select class="select-input select-input--sm" data-role="cc-trigger-select" aria-label="CC Trigger Mode">
                    <option value="any-value"${sw.midi.trigger !== 'high-only' ? ' selected' : ''}>Toggle (Any Value)</option>
                    <option value="high-only"${sw.midi.trigger === 'high-only' ? ' selected' : ''}>Momentary (≥ 64)</option>
                  </select>
                `
                    : ''
                }
                <div class="binding-box-actions">
                  <button type="button" class="btn btn-sm btn-learn${learningMidi ? ' is-learning' : ''}" data-role="learn-midi">
                    ${learningMidi ? 'Tap Pedal…' : 'MIDI Learn'}
                  </button>
                  <button type="button" class="btn btn-ghost btn-sm" data-role="clear-midi">Clear</button>
                </div>
              </div>

              <div class="binding-box">
                <span class="binding-box-label">Keyboard / HID</span>
                <span class="binding-box-val">${escapeHtml(formatKeyBinding(sw.key))}</span>
                <div class="binding-box-actions">
                  <button type="button" class="btn btn-sm btn-learn${learningKey ? ' is-learning' : ''}" data-role="learn-key">
                    ${learningKey ? 'Press Key…' : 'Key Learn'}
                  </button>
                  <button type="button" class="btn btn-ghost btn-sm" data-role="clear-key">Clear</button>
                </div>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  _renderLibrary(state) {
    const key = JSON.stringify([state.video.id, state.video.title, state.loop.activeBookmarkId, state.library]);
    if (this._lastRenderedLibraryKey === key) return;
    this._lastRenderedLibraryKey = key;

    const { el } = this;
    const videoId = state.video.id;

    if (!videoId) {
      el.libraryCurrentEmpty.hidden = false;
      el.libraryCurrentPanel.hidden = true;
    } else {
      el.libraryCurrentEmpty.hidden = true;
      el.libraryCurrentPanel.hidden = false;
      if (document.activeElement !== el.videoTitleInput) {
        el.videoTitleInput.value = state.video.title || '';
      }

      const bookmarks = state.library[videoId]?.bookmarks || [];
      if (bookmarks.length === 0) {
        el.currentRiffsList.innerHTML =
          '<p class="muted-note">No saved riffs for this video yet. Set an A–B loop and save it above.</p>';
      } else {
        el.currentRiffsList.innerHTML = bookmarks
          .map((bm) => {
            const active = state.loop.activeBookmarkId === bm.id ? ' is-active' : '';
            return `
              <div class="list-item${active}">
                <div class="list-item-main" data-select-bookmark="${escapeHtml(bm.id)}">
                  <div class="list-item-title">${escapeHtml(bm.label)}</div>
                  <div class="list-item-meta">${formatTime(bm.a, { decimals: true })} → ${formatTime(bm.b, { decimals: true })} · ${Math.round((bm.speed || 1) * 100)}%</div>
                </div>
                <div class="list-item-actions">
                  <button type="button" class="btn btn-sm" data-select-bookmark="${escapeHtml(bm.id)}">Loop</button>
                  <button type="button" class="btn btn-danger btn-sm" data-delete-bookmark="${escapeHtml(bm.id)}" title="Delete riff">✕</button>
                </div>
              </div>
            `;
          })
          .join('');
      }
    }

    const videos = getRecentVideos(state.library, 0);
    if (videos.length === 0) {
      el.savedVideosList.innerHTML = '<p class="muted-note">Loaded videos will appear here automatically.</p>';
    } else {
      el.savedVideosList.innerHTML = videos
        .map((v) => {
          const isCurrent = v.id === videoId ? ' is-active' : '';
          const riffCount = Array.isArray(v.bookmarks) ? v.bookmarks.length : 0;
          const thumb = getYouTubeThumbnailUrl(v.id);
          return `
            <div class="list-item list-item--with-thumb${isCurrent}">
              <img class="video-thumb-sm" src="${escapeHtml(thumb)}" alt="" loading="lazy" data-load-video="${escapeHtml(v.id)}">
              <div class="list-item-main" data-load-video="${escapeHtml(v.id)}">
                <div class="list-item-title">${escapeHtml(v.title || v.id)}</div>
                <div class="list-item-meta">${Math.round((v.lastSpeed || 1) * 100)}% · ${riffCount} riff${riffCount === 1 ? '' : 's'}</div>
              </div>
              <div class="list-item-actions">
                <button type="button" class="btn btn-sm" data-load-video="${escapeHtml(v.id)}">Load</button>
                <button type="button" class="btn btn-danger btn-sm" data-delete-video="${escapeHtml(v.id)}" title="Remove from library">✕</button>
              </div>
            </div>
          `;
        })
        .join('');
    }

    this._lastStateForRecents = state;
    this._renderRecents(state, videos);
  }

  _renderRecents(state, allVideos) {
    const { el } = this;
    const count = allVideos.length;
    el.btnRecentMenu.hidden = count === 0;
    el.recentCountBadge.textContent = String(count);
    el.recentStripCount.textContent = String(count);
    el.recentVideosSection.hidden = count === 0;

    if (count === 0) {
      if (this.recentPopoverOpen) this.setRecentPopoverOpen(false);
      el.recentVideosStrip.innerHTML = '';
      el.recentPopoverList.innerHTML = '';
      return;
    }

    const currentId = state.video.id;
    const stripVideos = allVideos.slice(0, 12);
    el.recentVideosStrip.innerHTML = stripVideos
      .map((v) => {
        const isCurrent = v.id === currentId;
        const riffCount = Array.isArray(v.bookmarks) ? v.bookmarks.length : 0;
        const thumb = getYouTubeThumbnailUrl(v.id);
        return `
          <div class="recent-card${isCurrent ? ' is-active' : ''}" data-load-video="${escapeHtml(v.id)}" title="Play ${escapeHtml(v.title || v.id)}">
            <div class="recent-card-thumb-wrap">
              <img class="recent-card-thumb" src="${escapeHtml(thumb)}" alt="" loading="lazy">
              ${isCurrent ? '<span class="recent-card-playing-tag">Active</span>' : ''}
              <button type="button" class="recent-card-remove" data-delete-video="${escapeHtml(v.id)}" title="Remove from recently played" aria-label="Remove ${escapeHtml(v.title || v.id)}">✕</button>
            </div>
            <div class="recent-card-body">
              <div class="recent-card-title">${escapeHtml(v.title || v.id)}</div>
              <div class="recent-card-meta">
                <span>${Math.round((v.lastSpeed || 1) * 100)}% speed</span>
                <span>${riffCount} riff${riffCount === 1 ? '' : 's'}</span>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    this._renderRecentPopoverList(state);
  }

  _renderRecentPopoverList(state) {
    const { el } = this;
    const allVideos = getRecentVideos(state.library, 0);
    el.recentFilterInput.hidden = allVideos.length <= 4;

    const q = this.recentFilterQuery;
    const filtered = q
      ? allVideos.filter(
          (v) =>
            (v.title || '').toLowerCase().includes(q) ||
            (v.id || '').toLowerCase().includes(q),
        )
      : allVideos;

    if (filtered.length === 0) {
      el.recentPopoverList.innerHTML =
        '<p class="muted-note" style="padding: 0.5rem;">No matching videos.</p>';
      return;
    }

    const currentId = state.video.id;
    el.recentPopoverList.innerHTML = filtered
      .map((v) => {
        const isCurrent = v.id === currentId;
        const riffCount = Array.isArray(v.bookmarks) ? v.bookmarks.length : 0;
        const thumb = getYouTubeThumbnailUrl(v.id);
        return `
          <div class="recent-pop-item${isCurrent ? ' is-active' : ''}" data-load-video="${escapeHtml(v.id)}">
            <img class="video-thumb-sm" src="${escapeHtml(thumb)}" alt="" loading="lazy">
            <div class="recent-pop-info">
              <div class="recent-pop-title">${escapeHtml(v.title || v.id)}</div>
              <div class="recent-pop-meta">${isCurrent ? 'Active · ' : ''}${Math.round((v.lastSpeed || 1) * 100)}% · ${riffCount} riff${riffCount === 1 ? '' : 's'}</div>
            </div>
            <button type="button" class="btn btn-danger btn-sm" data-delete-video="${escapeHtml(v.id)}" title="Remove">✕</button>
          </div>
        `;
      })
      .join('');
  }
}
