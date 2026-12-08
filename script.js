
// Hajime Kutsuwada 风格 - 纯手势生物细胞交互系统 V3
// 补齐动画、手势、细胞吞吃和音效

const canvas = document.getElementById('neuralCanvas');
const ctx = canvas.getContext('2d');

let width, height;
let currentLayout = 'dna';
let cells = [];
let particles = [];
let masterNeuron = null;
let isMasterActive = true;
let frameCount = 0;
let lastTime = performance.now();
let fps = 60;
let eatenCount = 0;
let rotationAngleY = 0;
let targetRotationAngleY = 0;

const handPosition = {
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
    active: false
};

let lastSpawnTime = 0;
let soundEnabled = true;
let audioContext = null;
let cameraStarted = false;
let lastPinch = false;
let lastIndexUp = false;

function resize() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
    if (cells.length && currentLayout !== 'random') initCells();
}

window.addEventListener('resize', resize);

// ==================== 音效系统 ====================

function getAudioContext() {
    if (!soundEnabled) return null;

    if (!audioContext) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        audioContext = new AudioCtx();
    }

    if (audioContext.state === 'suspended') {
        audioContext.resume();
    }

    return audioContext;
}

function playTone(
    freq = 440,
    duration = 0.12,
    type = 'sine',
    volume = 0.045,
    endFreq = null
) {
    const ac = getAudioContext();
    if (!ac) return;

    const osc = ac.createOscillator();
    const gain = ac.createGain();
    const now = ac.currentTime;

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freq), now);

    if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(
            Math.max(30, endFreq),
            now + duration
        );
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ac.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
}

function playSpawnSound() {
    playTone(520, 0.10, 'sine', 0.035, 880);
    setTimeout(() => {
        playTone(880, 0.08, 'triangle', 0.018, 1180);
    }, 45);
}

function playEatSound() {
    playTone(360, 0.22, 'sawtooth', 0.025, 85);
    setTimeout(() => {
        playTone(180, 0.16, 'sine', 0.025, 65);
    }, 65);
}

function playLayoutSound() {
    playTone(260, 0.08, 'square', 0.018, 520);
    setTimeout(() => {
        playTone(520, 0.12, 'sine', 0.02, 760);
    }, 65);
}

function playActivationSound() {
    playTone(220, 0.28, 'sine', 0.035, 660);
    setTimeout(() => {
        playTone(660, 0.18, 'triangle', 0.025, 990);
    }, 100);
}

function toggleSound() {
    soundEnabled = !soundEnabled;

    const btn = document.getElementById('soundToggle');

    if (btn) {
        btn.textContent = soundEnabled ? '音效：开启' : '音效：关闭';
    }

    if (soundEnabled) {
        playTone(660, 0.1, 'sine', 0.025, 880);
    }
}

// ==================== 细胞类 ====================

class Cell {
    constructor(x, y, type = 'normal', cellStyle = 0) {
        this.x = x;
        this.y = y;
        this.z = (Math.random() - 0.5) * 150;

        this.baseX = x;
        this.baseY = y;

        this.vx = (Math.random() - 0.5) * 0.6;
        this.vy = (Math.random() - 0.5) * 0.6;

        this.type = type;
        this.cellStyle = cellStyle;

        this.radius = type === 'master'
            ? 45
            : Math.random() * 8 + 12;

        this.targetRadius = this.radius;
        this.id = Math.floor(Math.random() * 900) + 100;
        this.pulsePhase = Math.random() * Math.PI * 2;
        this.dnaOffset = Math.random() * Math.PI * 2;

        this.lobes = Array.from(
            { length: 5 },
            () => Math.random() * 0.3 + 0.85
        );
    }

    update(targetX, targetY) {
        this.pulsePhase += 0.03;

        this.radius +=
            (this.targetRadius - this.radius) * 0.1;

        if (this.type === 'master') {
            this.x += (targetX - this.x) * 0.12;
            this.y += (targetY - this.y) * 0.12;

            this.x = Math.max(80, Math.min(width - 80, this.x));
            this.y = Math.max(80, Math.min(height - 80, this.y));

        } else if (currentLayout === 'chessboard') {
            this.x += (this.baseX - this.x) * 0.08;
            this.y += (this.baseY - this.y) * 0.08;

        } else if (currentLayout === 'dna') {
            this.dnaOffset += 0.025;

            const targetX = this.baseX;
            const targetY =
                this.baseY + Math.sin(this.dnaOffset) * 20;

            this.x += (targetX - this.x) * 0.08;
            this.y += (targetY - this.y) * 0.08;

        } else if (currentLayout === 'circular') {
            const cx = width / 2;
            const cy = height / 2;

            const dist = Math.hypot(
                this.baseX - cx,
                this.baseY - cy
            );

            const currentAngle =
                Math.atan2(this.baseY - cy, this.baseX - cx) + 0.0025;

            const targetX =
                cx + Math.cos(currentAngle) * dist;

            const targetY =
                cy + Math.sin(currentAngle) * dist;

            this.baseX = targetX;
            this.baseY = targetY;

            this.x += (targetX - this.x) * 0.08;
            this.y += (targetY - this.y) * 0.08;

        } else {
            this.x += this.vx;
            this.y += this.vy;

            if (this.x < 80 || this.x > width - 80) {
                this.vx *= -1;
            }

            if (this.y < 80 || this.y > height - 80) {
                this.vy *= -1;
            }
        }
    }

    draw(rotAngle) {
        ctx.save();

        const cx = width / 2;
        const cy = height / 2;

        const dx = this.x - cx;
        const dy = this.y - cy;

        const rx =
            dx * Math.cos(rotAngle) -
            this.z * Math.sin(rotAngle);

        const rz =
            dx * Math.sin(rotAngle) +
            this.z * Math.cos(rotAngle);

        const scale = 600 / (600 + rz);

        const drawX = cx + rx * scale;
        const drawY = cy + dy * scale;

        const currentRadius =
            this.radius * scale +
            Math.sin(this.pulsePhase) * 1.5;

        ctx.translate(drawX, drawY);

        // 主神经元
        if (this.type === 'master') {
            const grad = ctx.createRadialGradient(
                0, 0, 0,
                0, 0,
                currentRadius * 2.2
            );

            grad.addColorStop(0, 'rgba(0, 240, 255, 0.85)');
            grad.addColorStop(0.4, 'rgba(168, 85, 247, 0.35)');
            grad.addColorStop(1, 'transparent');

            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(0, 0, currentRadius * 2.2, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = '#00f0ff';
            ctx.lineWidth = 2.5;

            ctx.beginPath();
            ctx.arc(0, 0, currentRadius, 0, Math.PI * 2);
            ctx.stroke();

            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(0, 0, currentRadius * 0.3, 0, Math.PI * 2);
            ctx.fill();

            const masterTag =
                document.getElementById('masterTag');

            if (masterTag) {
                masterTag.style.left = `${drawX + 50}px`;
                masterTag.style.top = `${drawY - 20}px`;
                masterTag.classList.remove('hidden');

                const scaleTag =
                    document.getElementById('tagScale');

                if (scaleTag) {
                    scaleTag.innerText =
                        (this.radius / 45).toFixed(2) + 'x';
                }
            }

        } else {

            // 细胞样式一
            if (this.cellStyle === 0) {
                ctx.strokeStyle = 'rgba(0, 240, 255, 0.9)';
                ctx.fillStyle = 'rgba(0, 240, 255, 0.15)';
                ctx.lineWidth = 1.5;

                ctx.beginPath();

                for (let i = 0; i < 5; i++) {
                    const a =
                        (i / 5) * Math.PI * 2 +
                        this.pulsePhase * 0.2;

                    const r = currentRadius * this.lobes[i];

                    const px = Math.cos(a) * r;
                    const py = Math.sin(a) * r;

                    if (i === 0) {
                        ctx.moveTo(px, py);
                    } else {
                        ctx.lineTo(px, py);
                    }
                }

                ctx.closePath();
                ctx.fill();
                ctx.stroke();

            // 细胞样式二
            } else if (this.cellStyle === 1) {
                ctx.strokeStyle = 'rgba(236, 72, 153, 0.9)';
                ctx.lineWidth = 1.2;

                for (let i = 0; i < 8; i++) {
                    const a = (i / 8) * Math.PI * 2;
                    const r1 = currentRadius * 0.2;

                    const r2 =
                        currentRadius *
                        (1.1 + Math.sin(this.pulsePhase + i) * 0.2);

                    ctx.beginPath();
                    ctx.moveTo(
                        Math.cos(a) * r1,
                        Math.sin(a) * r1
                    );

                    ctx.lineTo(
                        Math.cos(a) * r2,
                        Math.sin(a) * r2
                    );

                    ctx.stroke();
                }

            // 细胞样式三
            } else if (this.cellStyle === 2) {
                ctx.fillStyle = 'rgba(168, 85, 247, 0.25)';
                ctx.strokeStyle = '#a855f7';
                ctx.lineWidth = 1.5;

                ctx.beginPath();
                ctx.arc(0, 0, currentRadius, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();

                ctx.fillStyle = '#00f0ff';
                ctx.beginPath();

                ctx.arc(
                    -currentRadius * 0.3,
                    0,
                    currentRadius * 0.25,
                    0,
                    Math.PI * 2
                );

                ctx.arc(
                    currentRadius * 0.3,
                    0,
                    currentRadius * 0.2,
                    0,
                    Math.PI * 2
                );

                ctx.fill();

            // 细胞样式四
            } else {
                ctx.strokeStyle = 'rgba(0, 240, 255, 0.7)';
                ctx.lineWidth = 1;

                const boxSize = currentRadius * 2.2;

                ctx.strokeRect(
                    -boxSize / 2,
                    -boxSize / 2,
                    boxSize,
                    boxSize
                );

                ctx.fillStyle = 'rgba(0, 240, 255, 0.9)';
                ctx.font = '9px "Share Tech Mono", monospace';

                ctx.fillText(
                    `ID:${this.id}`,
                    -boxSize / 2 + 3,
                    -boxSize / 2 - 3
                );

                ctx.fillStyle = '#ec4899';
                ctx.beginPath();
                ctx.arc(
                    0, 0,
                    currentRadius * 0.4,
                    0,
                    Math.PI * 2
                );
                ctx.fill();
            }
        }

        ctx.restore();
    }
}

// ==================== 初始化细胞 ====================

function initCells() {
    cells = [];

    if (isMasterActive) {
        masterNeuron = new Cell(
            width / 2,
            height / 2,
            'master'
        );

        cells.push(masterNeuron);
    } else {
        masterNeuron = null;
    }

    const count = 40;
    const cx = width / 2;
    const cy = height / 2;

    for (let i = 0; i < count; i++) {
        let x, y;

        if (currentLayout === 'chessboard') {
            const cols = 8;
            const rows = 5;

            const col = i % cols;
            const row = Math.floor(i / cols);

            const spacingX = 110;
            const spacingY = 85;

            const startX =
                cx - ((cols - 1) * spacingX) / 2;

            const startY =
                cy - ((rows - 1) * spacingY) / 2;

            x = startX + col * spacingX;
            y = startY + row * spacingY;

        } else if (currentLayout === 'dna') {
            const p = (i / count) - 0.5;
            const strand = i % 2 === 0 ? 1 : -1;

            x = cx + p * (width * 0.65);
            y = cy + strand * Math.sin(p * Math.PI * 4) * 110;

        } else if (currentLayout === 'circular') {
            const angle = (i / count) * Math.PI * 2;
            const radius = Math.min(width, height) * 0.28;

            x = cx + Math.cos(angle) * radius;
            y = cy + Math.sin(angle) * radius;

        } else {
            x = Math.random() * Math.max(1, width - 300) + 150;
            y = Math.random() * Math.max(1, height - 300) + 150;
        }

        cells.push(
            new Cell(x, y, 'normal', i % 4)
        );
    }

    updateNodeCounter();
}

// ==================== 新增细胞 ====================

function spawnCellAt(x, y) {
    const normalCells =
        cells.filter(c => c.type === 'normal').length;

    if (normalCells >= 120) return;

    const style = Math.floor(Math.random() * 4);

    cells.push(
        new Cell(x, y, 'normal', style)
    );

    updateNodeCounter();
    playSpawnSound();
}

// ==================== 粒子特效 ====================

class Spark {
    constructor(x, y) {
        this.x = x;
        this.y = y;

        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 5 + 2;

        this.vx = Math.cos(angle) * speed;
        this.vy = Math.sin(angle) * speed;

        this.alpha = 1;
        this.size = Math.random() * 3 + 1;
    }

    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.alpha -= 0.03;
    }

    draw() {
        ctx.save();

        ctx.globalAlpha = Math.max(this.alpha, 0);
        ctx.fillStyle = '#00f0ff';
        ctx.shadowBlur = 12;
        ctx.shadowColor = '#00f0ff';

        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }
}

// ==================== HUD 数据 ====================

function updateNodeCounter() {
    const el = document.getElementById('nodeCounter');

    if (el) {
        el.textContent =
            cells.length.toString().padStart(3, '0');
    }

    const eaten = document.getElementById('eatenCounter');

    if (eaten) {
        eaten.textContent =
            eatenCount.toString().padStart(3, '0');
    }
}

function updateHUD() {
    const fpsEl = document.getElementById('fpsCounter');

    if (fpsEl) {
        fpsEl.textContent = Math.round(fps);
    }

    const angleEl = document.getElementById('angleCounter');

    if (angleEl) {
        angleEl.textContent =
            `${Math.round(rotationAngleY * 180 / Math.PI)}°`;
    }

    const status = document.getElementById('gestureStatus');

    if (status) {
        status.textContent = handPosition.active
            ? 'HAND TRACKING'
            : 'WAITING FOR HAND';
    }
}

// ==================== 按钮功能 ====================

function setLayout(layout) {
    if (![
        'dna',
        'chessboard',
        'circular',
        'random'
    ].includes(layout)) return;

    currentLayout = layout;

    initCells();
    playLayoutSound();

    document.querySelectorAll('[data-layout]').forEach(btn => {
        btn.classList.toggle(
            'active',
            btn.dataset.layout === layout
        );
    });
}

function toggleSeedMaster() {
    isMasterActive = !isMasterActive;

    initCells();

    if (isMasterActive) {
        playActivationSound();
    }

    const tag = document.getElementById('masterTag');

    if (tag && !isMasterActive) {
        tag.classList.add('hidden');
    }
}

function resetView() {
    rotationAngleY = 0;
    targetRotationAngleY = 0;

    handPosition.x = width / 2;
    handPosition.y = height / 2;

    if (masterNeuron) {
        masterNeuron.x = width / 2;
        masterNeuron.y = height / 2;
    }

    playLayoutSound();
}

function clearScreen() {
    cells = [];
    particles = [];
    masterNeuron = null;

    updateNodeCounter();

    const tag = document.getElementById('masterTag');

    if (tag) {
        tag.classList.add('hidden');
    }

    playTone(180, 0.18, 'triangle', 0.025, 70);
}

// ==================== 细胞吞吃 ====================

function consumeNearbyCells() {
    if (!masterNeuron || !isMasterActive) return;

    let consumed = 0;

    for (let i = cells.length - 1; i >= 0; i--) {
        const cell = cells[i];

        if (cell.type === 'master') continue;

        const distance = Math.hypot(
            cell.x - masterNeuron.x,
            cell.y - masterNeuron.y
        );

        if (
            distance <
            masterNeuron.radius + cell.radius + 8
        ) {
            for (let j = 0; j < 7; j++) {
                particles.push(
                    new Spark(cell.x, cell.y)
                );
            }

            cells.splice(i, 1);
            eatenCount++;
            consumed++;
        }
    }

    if (consumed > 0) {
        updateNodeCounter();
        playEatSound();
    }
}

// ==================== 主动画循环 ====================

function animate(now) {
    requestAnimationFrame(animate);

    frameCount++;

    const delta = now - lastTime;

    if (delta >= 500) {
        fps = frameCount * 1000 / delta;
        frameCount = 0;
        lastTime = now;

        updateHUD();
    }

    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = 'rgba(2, 6, 18, 0.18)';
    ctx.fillRect(0, 0, width, height);

    rotationAngleY +=
        (targetRotationAngleY - rotationAngleY) * 0.08;

    const targetX = handPosition.active
        ? handPosition.x
        : width / 2;

    const targetY = handPosition.active
        ? handPosition.y
        : height / 2;

    for (const cell of cells) {
        cell.update(targetX, targetY);
    }

    consumeNearbyCells();

    for (const cell of cells) {
        cell.draw(rotationAngleY);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
        particles[i].update();
        particles[i].draw();

        if (particles[i].alpha <= 0) {
            particles.splice(i, 1);
        }
    }
}

// ==================== 手势识别 ====================

function setGestureText(text) {
    const el = document.getElementById('gestureStatus');

    if (el) {
        el.textContent = text;
    }
}

function onHandResults(results) {
    const camStatus = document.getElementById('camStatus');

    if (camStatus) {
        camStatus.textContent = 'CAMERA ACTIVE';
    }

    const landmarks = results.multiHandLandmarks;

    if (!landmarks || landmarks.length === 0) {
        handPosition.active = false;
        lastPinch = false;
        lastIndexUp = false;

        setGestureText('等待手势');
        return;
    }

    const hand = landmarks[0];

    const indexTip = hand[8];
    const thumbTip = hand[4];
    const indexPip = hand[6];
    const middleTip = hand[12];
    const middlePip = hand[10];

    // 镜像坐标
    handPosition.x = (1 - indexTip.x) * width;
    handPosition.y = indexTip.y * height;
    handPosition.active = true;

    const indexUp = indexTip.y < indexPip.y;
    const middleUp = middleTip.y < middlePip.y;

    const pinchDistance = Math.hypot(
        indexTip.x - thumbTip.x,
        indexTip.y - thumbTip.y
    );

    const pinching = pinchDistance < 0.055;

    if (pinching) {
        targetRotationAngleY +=
            (hand[9].x - hand[0].x) * 0.08;

        setGestureText('双指捏合 · 旋转视角');

        if (!lastPinch) {
            playTone(300, 0.08, 'sine', 0.02, 450);
        }

    } else if (indexUp && !middleUp) {
        setGestureText('食指竖起 · 生成细胞');

        const now = performance.now();

        if (
            !lastIndexUp &&
            now - lastSpawnTime > 350
        ) {
            spawnCellAt(
                handPosition.x,
                handPosition.y
            );

            lastSpawnTime = now;
        }

    } else {
        setGestureText('食指移动 · 引导主神经元');
    }

    lastPinch = pinching;
    lastIndexUp = indexUp && !middleUp;
}

// ==================== 摄像头启动 ====================

async function startCamera() {
    if (cameraStarted) return;

    if (
        typeof Hands === 'undefined' ||
        typeof Camera === 'undefined'
    ) {
        console.warn(
            'MediaPipe Hands 或 Camera 库未加载，请检查 HTML 中的 CDN 引入。'
        );

        const status = document.getElementById('camStatus');

        if (status) {
            status.textContent = 'MEDIAPIPE NOT LOADED';
        }

        return;
    }

    const videoElement =
        document.getElementById('webcamVideo');

    if (!videoElement) return;

    const hands = new Hands({
        locateFile: file =>
            `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
    });

    hands.setOptions({
        maxNumHands: 1,
        modelComplexity: 1,
        minDetectionConfidence: 0.65,
        minTrackingConfidence: 0.6
    });

    hands.onResults(onHandResults);

    const camera = new Camera(videoElement, {
        onFrame: async () => {
            await hands.send({
                image: videoElement
            });
        },
        width: 640,
        height: 480
    });

    try {
        await camera.start();

        cameraStarted = true;

        const status = document.getElementById('camStatus');

        if (status) {
            status.textContent = 'CAMERA ACTIVE';
        }

    } catch (error) {
        console.error('摄像头启动失败：', error);

        const status = document.getElementById('camStatus');

        if (status) {
            status.textContent = 'CAMERA ERROR';
        }
    }
}

// ==================== 页面启动 ====================

// 用户第一次点击页面后，浏览器才允许播放音效
document.addEventListener(
    'pointerdown',
    () => {
        if (soundEnabled) {
            getAudioContext();
        }
    },
    { once: true }
);

resize();
initCells();
requestAnimationFrame(animate);
startCamera();

// 供 HTML 按钮调用
window.setLayout = setLayout;
window.toggleSeedMaster = toggleSeedMaster;
window.resetView = resetView;
window.clearScreen = clearScreen;
window.toggleSound = toggleSound;

// ===== 音效测试按钮 =====
const soundTestButton = document.createElement('button');

soundTestButton.textContent = '♫ 测试音效';

soundTestButton.style.cssText = `
    position: fixed;
    right: 25px;
    bottom: 25px;
    z-index: 9999;
    padding: 12px 22px;
    color: #00f0ff;
    background: rgba(0, 20, 35, 0.9);
    border: 1px solid #00f0ff;
    border-radius: 8px;
    font-size: 14px;
    cursor: pointer;
    box-shadow: 0 0 15px rgba(0, 240, 255, 0.3);
`;

soundTestButton.onclick = async function () {
    soundEnabled = true;

    const ac = getAudioContext();

    if (!ac) {
        alert('浏览器不支持 Web Audio API');
        return;
    }

    try {
        await ac.resume();

        playTone(523, 0.25, 'sine', 0.15, 784);

        setTimeout(() => {
            playTone(784, 0.25, 'sine', 0.15, 1046);
        }, 300);

        soundTestButton.textContent = '♫ 正在测试';

        setTimeout(() => {
            soundTestButton.textContent = '♫ 测试音效';
        }, 800);

    } catch (error) {
        console.error('音效启动失败：', error);
        alert('音效启动失败，请检查浏览器');
    }
};

document.body.appendChild(soundTestButton);
