const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;

const SKILLS = [
  { id: "system_info", label: "System Info" },
  { id: "screenshot", label: "Screenshot" },
  { id: "open_url", label: "Open URL" },
  { id: "open_app", label: "Open App" },
  { id: "mouse_action", label: "Mouse Control" },
  { id: "keyboard_action", label: "Keyboard Control" },
  { id: "clipboard_read", label: "Read Clipboard" },
  { id: "clipboard_write", label: "Write Clipboard" },
  { id: "run_shell", label: "PowerShell Exec" },
];

const connDot = document.getElementById("conn-dot");
const connBadge = document.getElementById("conn-badge");
const pairForm = document.getElementById("pair-form");
const connectedPanel = document.getElementById("connected-panel");
const connectedInfo = document.getElementById("connected-info");
const pairError = document.getElementById("pair-error");
const serverUrlInput = document.getElementById("server-url");
const deviceNameInput = document.getElementById("device-name");
const pairingCodeInput = document.getElementById("pairing-code");
const connectBtn = document.getElementById("connect-btn");
const disconnectBtn = document.getElementById("disconnect-btn");

const hotkeyInput = document.getElementById("hotkey-input");
const recordHotkeyBtn = document.getElementById("record-hotkey-btn");
const saveHotkeyBtn = document.getElementById("save-hotkey-btn");
const hotkeyMsg = document.getElementById("hotkey-msg");

const skillsGrid = document.getElementById("skills-grid");
const logsList = document.getElementById("logs-list");
const folderInput = document.getElementById("folder-input");
const addFolderBtn = document.getElementById("add-folder-btn");
const scanFoldersBtn = document.getElementById("scan-folders-btn");
const folderMsg = document.getElementById("folder-msg");
const foldersList = document.getElementById("folders-list");

const listenerCard = document.getElementById("listener-card");
const openListenerBtn = document.getElementById("open-listener-btn");
const stopListenerBtn = document.getElementById("stop-listener-btn");
const vadStatus = document.getElementById("vad-status");
const meterFill = document.getElementById("meter-fill");
const liveTranscript = document.getElementById("live-transcript");
const listenerReply = document.getElementById("listener-reply");

let appStatus = null;
let recordingHotkey = false;

// Audio / VAD voice chunking state
let isListening = false;
let sessionId = "";
let chunkIndex = 0;
let mediaStream = null;
let audioCtx = null;
let processorNode = null;
let pcmBuffers = [];
let hasSpeechInChunk = false;
let silenceSinceMs = 0;
let chunkStartedMs = 0;
let speechRecognition = null;
let latestClientSpeech = "";
let latestInterimSpeech = "";
let accumulatedTranscript = [];

const SILENCE_RMS_THRESHOLD = 0.018;
const SILENCE_TRIGGER_MS = 950;
const TARGET_SAMPLE_RATE = 16000;

function renderStatus(status) {
  appStatus = status;
  serverUrlInput.value = status.serverUrl || "http://localhost:3000";
  deviceNameInput.value = status.deviceName || "Synapse-PC";
  if (!recordingHotkey) {
    hotkeyInput.value = status.hotkey || "CommandOrControl+Shift+Space";
  }

  if (status.connected) {
    connDot?.classList.add("connected");
    connBadge.textContent = "Connected";
    connBadge.className = "badge connected";
    pairForm.classList.add("hidden");
    connectedPanel.classList.remove("hidden");
    connectedInfo.textContent = `Connected to ${status.serverUrl} as ${status.deviceName}`;
  } else {
    connDot?.classList.remove("connected");
    connBadge.textContent = "Disconnected";
    connBadge.className = "badge disconnected";
    pairForm.classList.remove("hidden");
    connectedPanel.classList.add("hidden");
  }

  openListenerBtn.disabled = !status.connected;

  skillsGrid.innerHTML = "";
  for (const sk of SKILLS) {
    const label = document.createElement("label");
    label.className = "skill-item";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = status.enabledSkills.includes(sk.id);
    cb.addEventListener("change", async () => {
      const next = Array.from(skillsGrid.querySelectorAll("input"))
        .filter((el) => el.checked)
        .map((el) => el.dataset.skill);
      const updated = await invoke("set_enabled_skills", { skills: next });
      renderStatus(updated);
    });
    cb.dataset.skill = sk.id;
    const span = document.createElement("span");
    span.textContent = sk.label;
    label.appendChild(cb);
    label.appendChild(span);
    skillsGrid.appendChild(label);
  }

  if (foldersList) {
    foldersList.innerHTML = "";
    const folders = status.watchedFolders || [];
    if (folders.length === 0) {
      const empty = document.createElement("div");
      empty.className = "muted small";
      empty.textContent = "No watched folders added yet.";
      foldersList.appendChild(empty);
    } else {
      for (const folderPath of folders) {
        const row = document.createElement("div");
        row.className = "folder-item";
        const pathSpan = document.createElement("span");
        pathSpan.className = "folder-path";
        pathSpan.textContent = folderPath;
        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "btn btn-outline";
        removeBtn.textContent = "Remove";
        removeBtn.addEventListener("click", async () => {
          const updated = await invoke("remove_watched_folder", {
            path: folderPath,
          });
          renderStatus(updated);
        });
        row.appendChild(pathSpan);
        row.appendChild(removeBtn);
        foldersList.appendChild(row);
      }
    }
  }

  logsList.innerHTML = "";
  if (!status.logs || status.logs.length === 0) {
    const empty = document.createElement("div");
    empty.className = "muted small";
    empty.textContent = "No activity recorded yet.";
    logsList.appendChild(empty);
  } else {
    for (const log of status.logs) {
      const row = document.createElement("div");
      row.className = "log-item";
      const kindSpan = document.createElement("span");
      kindSpan.className = "log-kind";
      kindSpan.textContent = `[${log.kind}]`;
      row.appendChild(kindSpan);
      row.appendChild(document.createTextNode(String(log.message ?? "")));
      logsList.appendChild(row);
    }
  }
}

function downsampleBuffer(buffer, inputRate, outputRate) {
  if (inputRate === outputRate) return buffer;
  const ratio = inputRate / outputRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function encodeWavBase64(chunks, sampleRate) {
  let totalLen = 0;
  for (const c of chunks) totalLen += c.length;
  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }

  const resampled = downsampleBuffer(merged, sampleRate, TARGET_SAMPLE_RATE);
  const buffer = new ArrayBuffer(44 + resampled.length * 2);
  const view = new DataView(buffer);

  const writeStr = (pos, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(pos + i, s.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + resampled.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, TARGET_SAMPLE_RATE, true);
  view.setUint32(28, TARGET_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, resampled.length * 2, true);

  let idx = 44;
  for (let i = 0; i < resampled.length; i++) {
    const s = Math.max(-1, Math.min(1, resampled[i]));
    view.setInt16(idx, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    idx += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

async function flushVoiceChunk(isFinal) {
  const buffersToSend = pcmBuffers;
  const spoken = hasSpeechInChunk;
  const clientText = (latestClientSpeech || latestInterimSpeech).trim();
  const durationMs = Math.max(0, Date.now() - chunkStartedMs);

  pcmBuffers = [];
  hasSpeechInChunk = false;
  silenceSinceMs = 0;
  chunkStartedMs = Date.now();
  latestClientSpeech = "";
  latestInterimSpeech = "";

  if (!spoken && !isFinal && !clientText) {
    return;
  }

  chunkIndex += 1;
  const currentIdx = chunkIndex;
  const wavBase64 =
    buffersToSend.length > 0 && audioCtx
      ? encodeWavBase64(buffersToSend, audioCtx.sampleRate)
      : "";

  if (!wavBase64 && !isFinal && !clientText) return;

  vadStatus.textContent = isFinal
    ? "Finalizing & sending to Synapse Agent..."
    : `Silence detected → transcribing chunk #${currentIdx}...`;

  try {
    const res = await invoke("send_voice_chunk", {
      sessionId,
      chunkIndex: currentIdx,
      audioBase64: wavBase64,
      mimeType: "audio/wav",
      durationMs,
      isFinal,
      clientTranscript: clientText || null,
    });

    if (res.chunkTranscript) {
      accumulatedTranscript.push(res.chunkTranscript);
      liveTranscript.textContent = accumulatedTranscript.join(" ");
    } else if (res.fullTranscript) {
      liveTranscript.textContent = res.fullTranscript;
    } else if (isFinal) {
      liveTranscript.textContent =
        "No speech detected (check mic permission or speak closer to mic).";
    }

    if (isFinal && res.agentReply) {
      listenerReply.textContent = res.agentReply;
      listenerReply.classList.remove("hidden");
    }
    if (isFinal) {
      vadStatus.textContent = "Sent to Synapse — new module & conversation created.";
      stopListenerBtn.textContent = "Close";
      openListenerBtn.textContent = "Start Voice Listener";
    } else {
      vadStatus.textContent = "Listening... speak naturally, press Enter to stop.";
    }
  } catch (err) {
    vadStatus.textContent = `Chunk error: ${err}`;
  }
}

async function startListening() {
  if (isListening) return;
  if (!appStatus?.connected) {
    pairError.textContent = "Connect to Online Synapse App before using voice listener.";
    pairError.classList.remove("hidden");
    return;
  }

  pairError.classList.add("hidden");
  listenerCard.classList.remove("hidden");
  stopListenerBtn.textContent = "Stop (Enter)";
  openListenerBtn.textContent = "Stop Voice Listener";
  listenerReply.classList.add("hidden");
  listenerReply.textContent = "";
  liveTranscript.textContent = "Listening for speech...";
  accumulatedTranscript = [];
  latestClientSpeech = "";
  latestInterimSpeech = "";
  pcmBuffers = [];
  hasSpeechInChunk = false;
  silenceSinceMs = 0;
  chunkIndex = 0;
  sessionId = `voice-${Date.now()}`;
  chunkStartedMs = Date.now();
  isListening = true;

  await invoke("set_listening_state", { listening: true });

  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioCtx = new AudioContext();
    if (audioCtx.state === "suspended") {
      await audioCtx.resume();
    }
    const source = audioCtx.createMediaStreamSource(mediaStream);
    processorNode = audioCtx.createScriptProcessor(4096, 1, 1);

    processorNode.onaudioprocess = (event) => {
      if (!isListening) return;
      const input = event.inputBuffer.getChannelData(0);
      const copy = new Float32Array(input);
      pcmBuffers.push(copy);

      let sum = 0;
      for (let i = 0; i < copy.length; i++) sum += copy[i] * copy[i];
      const rms = Math.sqrt(sum / copy.length);
      meterFill.style.width = `${Math.min(100, Math.round(rms * 650))}%`;

      const now = Date.now();
      if (rms >= SILENCE_RMS_THRESHOLD) {
        hasSpeechInChunk = true;
        silenceSinceMs = 0;
        vadStatus.textContent = "Speaking... (pause for silence chunk, Enter to stop)";
      } else if (hasSpeechInChunk) {
        if (silenceSinceMs === 0) {
          silenceSinceMs = now;
        } else if (now - silenceSinceMs >= SILENCE_TRIGGER_MS) {
          void flushVoiceChunk(false);
        }
      }
    };

    source.connect(processorNode);
    processorNode.connect(audioCtx.destination);

    // Optional browser SpeechRecognition fallback if no cloud audio key is configured
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec) {
      speechRecognition = new SpeechRec();
      speechRecognition.continuous = true;
      speechRecognition.interimResults = true;
      speechRecognition.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const text = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            latestClientSpeech = `${latestClientSpeech} ${text}`.trim();
            latestInterimSpeech = "";
          } else {
            interim += text;
          }
        }
        if (interim.trim()) {
          latestInterimSpeech = interim.trim();
        }
        const preview = [...accumulatedTranscript, latestClientSpeech, interim]
          .filter(Boolean)
          .join(" ");
        if (preview) liveTranscript.textContent = preview;
      };
      try {
        speechRecognition.start();
      } catch {
        // Ignore if SpeechRecognition unavailable in WebView2
      }
    }
  } catch (err) {
    vadStatus.textContent = `Microphone error: ${err}`;
    await stopListening(false);
  }
}

async function stopListening(sendFinal = true) {
  if (!isListening) return;
  isListening = false;
  meterFill.style.width = "0%";

  try {
    if (speechRecognition) {
      speechRecognition.stop();
      speechRecognition = null;
    }
  } catch {}

  if (processorNode) {
    processorNode.disconnect();
    processorNode = null;
  }
  if (mediaStream) {
    mediaStream.getTracks().forEach((t) => t.stop());
    mediaStream = null;
  }

  await invoke("set_listening_state", { listening: false });

  if (sendFinal) {
    await flushVoiceChunk(true);
  }

  if (audioCtx) {
    await audioCtx.close().catch(() => {});
    audioCtx = null;
  }
}

connectBtn.addEventListener("click", async () => {
  pairError.classList.add("hidden");
  connectBtn.disabled = true;
  try {
    const status = await invoke("pair_with_online", {
      serverUrl: serverUrlInput.value,
      pairingCode: pairingCodeInput.value,
      deviceName: deviceNameInput.value || "Synapse-PC",
    });
    pairingCodeInput.value = "";
    renderStatus(status);
  } catch (err) {
    pairError.textContent = String(err);
    pairError.classList.remove("hidden");
  } finally {
    connectBtn.disabled = false;
  }
});

disconnectBtn.addEventListener("click", async () => {
  await stopListening(false);
  const status = await invoke("disconnect_online");
  renderStatus(status);
});

openListenerBtn.addEventListener("click", () => {
  if (isListening) void stopListening(true);
  else void startListening();
});

stopListenerBtn.addEventListener("click", () => {
  if (isListening) {
    void stopListening(true);
  } else {
    listenerCard.classList.add("hidden");
  }
});

recordHotkeyBtn.addEventListener("click", () => {
  recordingHotkey = true;
  hotkeyMsg.textContent = "Press your desired key combo now (e.g. Ctrl+Shift+Space)...";
  hotkeyInput.focus();
});

window.addEventListener("keydown", (e) => {
  if (recordingHotkey) {
    e.preventDefault();
    if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return;
    const parts = [];
    if (e.ctrlKey || e.metaKey) parts.push("CommandOrControl");
    if (e.altKey) parts.push("Alt");
    if (e.shiftKey) parts.push("Shift");
    const keyName = e.key === " " ? "Space" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
    parts.push(keyName);
    hotkeyInput.value = parts.join("+");
    recordingHotkey = false;
    hotkeyMsg.textContent = "Click 'Save Hotkey' to apply.";
    return;
  }

  if (isListening && e.key === "Enter") {
    e.preventDefault();
    void stopListening(true);
  }
});

saveHotkeyBtn.addEventListener("click", async () => {
  hotkeyMsg.textContent = "";
  try {
    const status = await invoke("set_hotkey", { hotkey: hotkeyInput.value });
    renderStatus(status);
    hotkeyMsg.textContent = `Active hotkey: ${status.hotkey}`;
  } catch (err) {
    hotkeyMsg.textContent = String(err);
  }
});

if (addFolderBtn) {
  addFolderBtn.addEventListener("click", async () => {
    if (folderMsg) folderMsg.textContent = "";
    try {
      const status = await invoke("add_watched_folder", {
        path: folderInput.value,
      });
      folderInput.value = "";
      renderStatus(status);
      if (folderMsg) folderMsg.textContent = "Folder added and queued for MemRooms sync.";
    } catch (err) {
      if (folderMsg) folderMsg.textContent = String(err);
    }
  });
}

if (scanFoldersBtn) {
  scanFoldersBtn.addEventListener("click", async () => {
    if (folderMsg) folderMsg.textContent = "Scanning watched folders...";
    try {
      const count = await invoke("scan_watched_folders");
      if (folderMsg) {
        folderMsg.textContent = `Synced ${count} new or updated file(s) into MemRooms.`;
      }
    } catch (err) {
      if (folderMsg) folderMsg.textContent = String(err);
    }
  });
}

listen("inter://status-changed", (event) => {
  renderStatus(event.payload);
});

listen("inter://toggle-listener", () => {
  if (isListening) void stopListening(true);
  else void startListening();
});

listen("inter://stop-listener", () => {
  if (isListening) void stopListening(true);
});

(async () => {
  const initial = await invoke("get_status");
  renderStatus(initial);
})();
