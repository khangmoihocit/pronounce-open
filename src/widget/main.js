import { createAssessorService, MODEL_STATUS } from './assessorService.js';
import { createWidgetBridge } from './bridge.js';
import { getWidgetConfig } from './config.js';

const EXAMPLES = [
  'The quick brown fox jumps over the lazy dog',
  'I would like a cup of coffee, please',
  'She sells seashells by the seashore',
  'We are going to the theatre on Thursday',
];

const $ = (id) => document.getElementById(id);

function formatMb(bytes) {
  return `${(bytes / 1e6).toFixed(1)} MB`;
}

function escapeHtml(text) {
  return String(text || '').replace(/[&<>"]/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
  }[c]));
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
}

function statusCopy(state) {
  switch (state.status) {
    case MODEL_STATUS.DOWNLOADING: {
      const pct = Math.round((state.progress || 0) * 100);
      const sizeText = state.totalBytes
        ? `${formatMb(state.loadedBytes)} / ${formatMb(state.totalBytes)} (${pct}%)`
        : `${formatMb(state.loadedBytes)}`;
      return {
        title: `Đang tải model... ${pct}%`,
        desc: `Đã tải ${sizeText}. Model sẽ được lưu cache cho các lần sau.`,
        btnLabel: 'Đang tải...',
        btnDisabled: true,
        showProgress: true,
        showClear: false,
      };
    }
    case MODEL_STATUS.INITIALIZING:
      return {
        title: 'Đang nạp model vào bộ nhớ...',
        desc: 'Đang khởi tạo ONNX Runtime Web, vui lòng chờ vài giây.',
        btnLabel: 'Đang khởi tạo...',
        btnDisabled: true,
        showProgress: true,
        showClear: false,
      };
    case MODEL_STATUS.CACHED:
      return {
        title: 'Model đã có sẵn trong Cache',
        desc: 'Bấm Kích hoạt hoặc đang nạp tự động từ trình duyệt (~123 MB).',
        btnLabel: 'Kích hoạt AI',
        btnDisabled: false,
        showProgress: false,
        showClear: true,
      };
    case MODEL_STATUS.READY:
      return {
        title: 'AI Chấm phát âm sẵn sàng',
        desc: `Chạy offline trên trình duyệt (${state.backend || 'wasm'}, ${state.threads || 1} luồng).`,
        btnLabel: 'Đã sẵn sàng ✓',
        btnDisabled: true,
        showProgress: false,
        showClear: true,
      };
    case MODEL_STATUS.ERROR:
      return {
        title: 'Không thể tải model AI',
        desc: state.error || 'Vui lòng kiểm tra kết nối mạng và thử lại.',
        btnLabel: 'Thử tải lại (123 MB)',
        btnDisabled: false,
        showProgress: false,
        showClear: Boolean(state.cached),
      };
    case MODEL_STATUS.IDLE:
    default:
      return {
        title: 'Chưa tải model AI',
        desc: 'Tải student.int8.onnx (~123 MB) một lần để chấm phát âm chuẩn từng âm vị.',
        btnLabel: 'Tải Model (123 MB)',
        btnDisabled: false,
        showProgress: false,
        showClear: false,
      };
  }
}

function renderStatusUI(state, embed) {
  const copy = statusCopy(state);
  const pct = Math.round((state.progress || 0) * 100);

  if (embed) {
    $('embed-dot').dataset.state = state.status;
    $('embed-title').textContent = copy.title;
    $('embed-subtitle').textContent = copy.desc;
    $('embed-load-btn').textContent = copy.btnLabel;
    $('embed-load-btn').disabled = copy.btnDisabled;
    $('embed-clear-btn').hidden = !copy.showClear;
    $('embed-progress-wrap').hidden = !copy.showProgress;
    $('embed-progress-bar').style.width = `${pct}%`;
    return;
  }

  $('standalone-dot').dataset.state = state.status;
  $('standalone-status-title').textContent = copy.title;
  $('standalone-status-desc').textContent = copy.desc;
  $('standalone-load-btn').textContent = copy.btnLabel;
  $('standalone-load-btn').disabled = copy.btnDisabled;
  $('standalone-clear-btn').hidden = !copy.showClear;
  $('standalone-progress-wrap').hidden = !copy.showProgress;
  $('standalone-progress-bar').style.width = `${pct}%`;

  const ready = state.status === MODEL_STATUS.READY;
  $('record-btn').disabled = !ready;
  $('file-input').disabled = !ready;
  if (ready && $('assess-status').textContent.includes('Hãy tải model')) {
    $('assess-status').textContent = 'Model đã sẵn sàng. Bấm Ghi âm hoặc chọn file audio để chấm.';
  }
}

function renderStandaloneResult(result, sentence) {
  $('result-card').hidden = false;
  $('score-total').textContent = result.score === null ? '?' : String(Math.round(result.score));
  $('score-accuracy').textContent = result.scores?.accuracy ?? '-';
  $('score-fluency').textContent = result.scores?.fluency ?? '-';
  $('score-prosodic').textContent = result.scores?.prosodic ?? '-';

  const reasonsEl = $('result-reasons');
  reasonsEl.hidden = !result.reasons?.length;
  reasonsEl.textContent = result.reasons?.length
    ? `Lưu ý độ tin cậy: ${result.reasons.join('; ')}.`
    : '';

  const byPos = new Map((result.words || []).map((w) => [w.position, w]));
  const tokens = sentence.split(/(\s+)/);
  let pos = 0;
  $('result-words').innerHTML = tokens
    .map((token) => {
      if (/^\s+$/.test(token)) return token;
      if (!/[\p{L}\p{N}]/u.test(token)) return escapeHtml(token);
      const report = byPos.get(pos++);
      const bad = Boolean(report?.mispronounced);
      const title = report
        ? `Expected /${(report.expected || []).join('')}/ · Heard /${(report.actual || []).join('')}/`
        : '';
      return `<span class="w${bad ? ' bad' : ''}" title="${escapeHtml(title)}">${escapeHtml(token)}</span>`;
    })
    .join('');

  const flagged = (result.words || []).filter((w) => w.mispronounced);
  $('result-details').innerHTML = flagged.length
    ? flagged
        .map((w) => {
          const phoneNotes = (w.phones || [])
            .filter((p) => p.confidence >= 0.5)
            .map((p) =>
              p.heard
                ? `/${escapeHtml(p.expected)}/ nghe giống /${escapeHtml(p.heard)}/`
                : `thiếu âm /${escapeHtml(p.expected)}/`,
            );
          const desc = w.missing ? 'bỏ sót từ' : phoneNotes.join(', ') || 'phát âm chưa rõ';
          return `<div><b>${escapeHtml(w.word)}</b> <span class="ipa">/${escapeHtml((w.expected || []).join(''))}/</span>: ${desc}</div>`;
        })
        .join('')
    : '<div>Tất cả các từ đều đạt yêu cầu.</div>';

  const t = result.timings || {};
  $('result-timing').textContent =
    `${t.durationSeconds ?? 0}s audio · decode ${t.decodeMs ?? 0}ms · model ${t.modelMs ?? 0}ms · total ${t.totalMs ?? 0}ms`;
}

function setupStandaloneControls(service) {
  const chipsEl = $('example-chips');
  EXAMPLES.forEach((text) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.textContent = text;
    chip.onclick = () => {
      $('sentence-input').value = text;
    };
    chipsEl.append(chip);
  });

  async function runAssess(audioBuffer) {
    const sentence = $('sentence-input').value.trim();
    const accent = $('accent-select')?.value === 'uk' ? 'uk' : 'us';
    if (!sentence) {
      $('assess-status').textContent = 'Vui lòng nhập câu tiếng Anh mẫu trước.';
      return;
    }
    $('assess-status').textContent = `Đang phân tích phát âm (${accent.toUpperCase()})...`;
    const result = await service.assess({ audioBuffer, sentence, accent });
    renderStandaloneResult(result, sentence);
    $('assess-status').textContent = 'Chấm điểm xong.';
  }

  $('file-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await runAssess(await file.arrayBuffer());
    } catch (err) {
      $('assess-status').textContent = err?.message || 'Không thể phân tích file audio.';
    }
  });

  let recorder = null;
  $('record-btn').addEventListener('click', async () => {
    if (recorder) {
      recorder.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false },
      });
      const chunks = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data?.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        recorder = null;
        $('record-btn').textContent = 'Ghi âm';
        $('record-btn').classList.remove('recording');
        try {
          await runAssess(await blob.arrayBuffer());
        } catch (err) {
          $('assess-status').textContent = err?.message || 'Lỗi chấm phát âm.';
        }
      };
      recorder.start();
      $('record-btn').textContent = 'Dừng ghi âm';
      $('record-btn').classList.add('recording');
      $('assess-status').textContent = 'Đang ghi âm... hãy đọc câu mẫu.';
    } catch (err) {
      $('assess-status').textContent = err?.message || 'Không truy cập được micro.';
    }
  });
}

async function boot() {
  const config = getWidgetConfig();
  applyTheme(config.theme);

  if (config.embed) {
    document.body.classList.add('is-embed');
    $('embed-root').hidden = false;
    $('embed-source-link').href = config.sourceRepoUrl;
  } else {
    $('standalone-root').hidden = false;
    $('standalone-source-link').href = config.sourceRepoUrl;
  }

  const service = createAssessorService(config);
  service.subscribe((state) => renderStatusUI(state, config.embed));

  const onLoadClick = () => {
    service.loadModel().catch(() => {});
  };
  const onClearClick = async () => {
    await service.clearModel().catch(() => {});
    // Standalone tabs retain Chrome's grown WebAssembly.Memory until reloaded.
    if (!config.embed) {
      window.location.reload();
    }
  };

  if (config.embed) {
    $('embed-load-btn').addEventListener('click', onLoadClick);
    $('embed-clear-btn').addEventListener('click', onClearClick);
  } else {
    $('standalone-load-btn').addEventListener('click', onLoadClick);
    $('standalone-clear-btn').addEventListener('click', onClearClick);
    setupStandaloneControls(service);
  }

  createWidgetBridge({ service, config });
  // Check cache status without eagerly allocating ONNX WASM RAM until user speaks in Shadowing.
  await service.checkCache({ autoInitIfCached: false });
}

boot();
