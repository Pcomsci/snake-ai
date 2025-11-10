import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Play,
  Volume2,
  VolumeX,
  Home,
  Zap,
  Crown,
  Star,
} from 'lucide-react';
import { Hands, HAND_CONNECTIONS } from '@mediapipe/hands';
import { Camera } from '@mediapipe/camera_utils';

const GRID_SIZE = 30;
const CELL_SIZE = 20;
const INITIAL_SNAKE = [{ x: 15, y: 15 }];
const INITIAL_DIRECTION = { x: 1, y: 0 };
const GAME_SPEED = 180;

export default function SnakeGame() {
  const [snake, setSnake] = useState(INITIAL_SNAKE);
  const [direction, setDirection] = useState(INITIAL_DIRECTION);
  const [apple, setApple] = useState({ x: 20, y: 15 });
  const [isGameOver, setIsGameOver] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [gameMode, setGameMode] = useState('classic');
  const [walls, setWalls] = useState([]);
  const [particles, setParticles] = useState([]);
  const [combo, setCombo] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [showMenu, setShowMenu] = useState(true);
  const [gameSpeed, setGameSpeed] = useState(GAME_SPEED);
  const [goldenApple, setGoldenApple] = useState(null);

  // ใช้นิ้วชี้เพื่อ "พร้อมเริ่มเกม" + countdown
  const [isCalibrating, setIsCalibrating] = useState(false);
  const [countdown, setCountdown] = useState(0);

  const directionRef = useRef(direction);
  const snakeRef = useRef(snake);

  const videoRef = useRef(null);
  const canvasRef = useRef(null); // canvas วาดเส้นมือ

  const isCalibratingRef = useRef(isCalibrating);
  const countdownRef = useRef(countdown);

  // เก็บตำแหน่งนิ้วชี้ล่าสุด (normalized 0–1)
  const lastFingerNormRef = useRef(null);
  // เก็บจุดสำหรับวาด trail ตามนิ้ว
  const fingerTrailRef = useRef([]);

  useEffect(() => {
    isCalibratingRef.current = isCalibrating;
  }, [isCalibrating]);

  useEffect(() => {
    countdownRef.current = countdown;
  }, [countdown]);

  useEffect(() => {
    directionRef.current = direction;
  }, [direction]);

  useEffect(() => {
    snakeRef.current = snake;
  }, [snake]);

  const playSound = (frequency, duration) => {
    if (isMuted) return;
    try {
      const audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();
      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);
      oscillator.frequency.value = frequency;
      oscillator.type = 'sine';
      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(
        0.01,
        audioContext.currentTime + duration
      );
      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + duration);
    } catch (error) {
      // ignore
    }
  };

  const generateApple = useCallback(() => {
    let newApple;
    do {
      newApple = {
        x: Math.floor(Math.random() * GRID_SIZE),
        y: Math.floor(Math.random() * GRID_SIZE),
      };
    } while (
      snake.some((s) => s.x === newApple.x && s.y === newApple.y) ||
      walls.some((w) => w.x === newApple.x && w.y === newApple.y)
    );
    return newApple;
  }, [snake, walls]);

  const createParticles = (x, y, color = '#ef4444') => {
    const newParticles = [];
    for (let i = 0; i < 8; i++) {
      newParticles.push({
        id: Date.now() + i + Math.random(),
        x: x * CELL_SIZE + CELL_SIZE / 2,
        y: y * CELL_SIZE + CELL_SIZE / 2,
        vx: (Math.random() - 0.5) * 6,
        vy: (Math.random() - 0.5) * 6,
        life: 1,
        color,
      });
    }
    setParticles((prev) => [...prev, ...newParticles]);
  };

  const generateWalls = () => {
    const wallCount = Math.floor(GRID_SIZE * GRID_SIZE * 0.05);
    const newWalls = [];
    for (let i = 0; i < wallCount; i++) {
      newWalls.push({
        x: Math.floor(Math.random() * GRID_SIZE),
        y: Math.floor(Math.random() * GRID_SIZE),
      });
    }
    return newWalls;
  };

  const resetGame = () => {
    setSnake(INITIAL_SNAKE);
    setDirection(INITIAL_DIRECTION);
    directionRef.current = INITIAL_DIRECTION;
    snakeRef.current = INITIAL_SNAKE;
    setApple({ x: 20, y: 15 });
    setIsGameOver(false);
    setIsPlaying(false);
    setScore(0);
    setCombo(0);
    setParticles([]);
    setGameSpeed(GAME_SPEED);
    setGoldenApple(null);
    if (gameMode === 'walls') {
      setWalls(generateWalls());
    } else {
      setWalls([]);
    }
    setIsCalibrating(false);
    setCountdown(0);
    lastFingerNormRef.current = null;
    fingerTrailRef.current = [];
  };

  const startGame = () => {
    if (isGameOver) {
      resetGame();
    }
    setShowMenu(false);
    setIsGameOver(false);
    setIsPlaying(false);      // ยังไม่วิ่ง
    setIsCalibrating(true);   // รอ "ยกนิ้วชี้"
    setCountdown(0);
    lastFingerNormRef.current = null;
    fingerTrailRef.current = [];
  };

  const handleModeChange = (mode) => {
    setGameMode(mode);
    resetGame();
  };

  // helper: พยายามเปลี่ยนทิศ แต่เช็คก่อนว่าชนตัวเองไหม
  const trySetDirection = (newDir) => {
    const cur = directionRef.current;

    // กันหมุนกลับ 180°
    if (cur.x === -newDir.x && cur.y === -newDir.y) return;

    const currentSnake = snakeRef.current;
    if (currentSnake && currentSnake.length > 0) {
      const head = currentSnake[0];
      const next = { x: head.x + newDir.x, y: head.y + newDir.y };

      // ถ้าช่องถัดไปเป็นตัวงูเอง → ไม่ยอมเปลี่ยนทิศ
      const willHitBody = currentSnake.some(
        (s) => s.x === next.x && s.y === next.y
      );
      if (willHitBody) return;
    }

    directionRef.current = newDir;
    setDirection(newDir);
  };

  // นับถอยหลัง 5 วิ แล้วเริ่มเกม
  useEffect(() => {
    if (countdown <= 0) return;

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setIsCalibrating(false);
          setIsPlaying(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [countdown]);

  // คีย์บอร์ดควบคุมงู (backup)
  useEffect(() => {
    const handleKeyPress = (e) => {
      if (showMenu) return;

      if (
        !isPlaying &&
        !isGameOver &&
        !isCalibrating &&
        [
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
          'w',
          's',
          'a',
          'd',
        ].includes(e.key)
      ) {
        setIsPlaying(true);
      }

      switch (e.key) {
        case 'ArrowUp':
        case 'w':
          if (directionRef.current.y === 0) {
            trySetDirection({ x: 0, y: -1 });
          }
          break;
        case 'ArrowDown':
        case 's':
          if (directionRef.current.y === 0) {
            trySetDirection({ x: 0, y: 1 });
          }
          break;
        case 'ArrowLeft':
        case 'a':
          if (directionRef.current.x === 0) {
            trySetDirection({ x: -1, y: 0 });
          }
          break;
        case 'ArrowRight':
        case 'd':
          if (directionRef.current.x === 0) {
            trySetDirection({ x: 1, y: 0 });
          }
          break;
        case 'Escape':
          if (isPlaying) setIsPlaying(false);
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [isPlaying, isGameOver, showMenu, isCalibrating]);

  // ลูปเกมหลัก
  useEffect(() => {
    if (!isPlaying || isGameOver) return;

    const gameLoop = setInterval(() => {
      setSnake((prevSnake) => {
        const head = prevSnake[0];
        const newHead = {
          x: head.x + directionRef.current.x,
          y: head.y + directionRef.current.y,
        };

        if (
          newHead.x < 0 ||
          newHead.x >= GRID_SIZE ||
          newHead.y < 0 ||
          newHead.y >= GRID_SIZE
        ) {
          setIsGameOver(true);
          setIsPlaying(false);
          playSound(100, 0.5);
          if (score > highScore) setHighScore(score);
          return prevSnake;
        }

        if (prevSnake.some((s) => s.x === newHead.x && s.y === newHead.y)) {
          setIsGameOver(true);
          setIsPlaying(false);
          playSound(100, 0.5);
          if (score > highScore) setHighScore(score);
          return prevSnake;
        }

        if (
          gameMode === 'walls' &&
          walls.some((w) => w.x === newHead.x && w.y === newHead.y)
        ) {
          setIsGameOver(true);
          setIsPlaying(false);
          playSound(100, 0.5);
          if (score > highScore) setHighScore(score);
          return prevSnake;
        }

        const newSnake = [newHead, ...prevSnake];

        if (newHead.x === apple.x && newHead.y === apple.y) {
          const points = 10 + combo * 2;
          setScore((prev) => prev + points);
          setCombo((prev) => prev + 1);
          playSound(523.25, 0.2);
          createParticles(apple.x, apple.y, '#ef4444');
          setApple(generateApple());

          if (Math.random() < 0.2 && !goldenApple) {
            setGoldenApple(generateApple());
          }

          if (gameMode === 'speed') {
            setGameSpeed((prev) => Math.max(50, prev - 5));
          }
        } else if (
          goldenApple &&
          newHead.x === goldenApple.x &&
          newHead.y === goldenApple.y
        ) {
          setScore((prev) => prev + 50);
          playSound(880, 0.3);
          createParticles(goldenApple.x, goldenApple.y, '#fbbf24');
          setGoldenApple(null);
        } else {
          newSnake.pop();
          setCombo(0);
        }

        return newSnake;
      });
    }, gameSpeed);

    return () => clearInterval(gameLoop);
  }, [
    isPlaying,
    apple,
    isGameOver,
    score,
    highScore,
    generateApple,
    gameMode,
    walls,
    gameSpeed,
    combo,
    goldenApple,
  ]);

  // particles
  useEffect(() => {
    if (particles.length === 0) return;
    const particleInterval = setInterval(() => {
      setParticles((prev) =>
        prev
          .map((p) => ({
            ...p,
            x: p.x + p.vx,
            y: p.y + p.vy,
            life: p.life - 0.05,
          }))
          .filter((p) => p.life > 0)
      );
    }, 50);
    return () => clearInterval(particleInterval);
  }, [particles]);

  // MediaPipe + กล้อง + วาดเส้นมือ (ใช้เฉพาะนิ้วชี้)
  useEffect(() => {
    if (showMenu) return;

    const video = videoRef.current;
    if (!video) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      console.warn('Camera not supported on this browser');
      return;
    }

    let camera = null;

    const hands = new Hands({
      locateFile: (file) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });

    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.7,
      minTrackingConfidence: 0.7,
    });

    const drawHand = (landmarks, trailNorm) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const width = (canvas.width = canvas.clientWidth);
      const height = (canvas.height = canvas.clientHeight);

      ctx.clearRect(0, 0, width, height);

      // วาดโครงมือ
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#22c55e';
      ctx.fillStyle = '#22c55e';

      HAND_CONNECTIONS.forEach(([start, end]) => {
        const s = landmarks[start];
        const e = landmarks[end];
        if (!s || !e) return;
        ctx.beginPath();
        ctx.moveTo(s.x * width, s.y * height);
        ctx.lineTo(e.x * width, e.y * height);
        ctx.stroke();
      });

      landmarks.forEach((lm) => {
        const x = lm.x * width;
        const y = lm.y * height;
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      });

      // วาด trail ตามนิ้วชี้
      if (trailNorm && trailNorm.length > 1) {
        ctx.lineWidth = 4;
        const gradient = ctx.createLinearGradient(0, 0, width, height);
        gradient.addColorStop(0, 'rgba(74, 222, 128, 0.9)');
        gradient.addColorStop(1, 'rgba(34, 197, 94, 0.3)');
        ctx.strokeStyle = gradient;

        ctx.beginPath();
        const first = trailNorm[0];
        ctx.moveTo(first.x * width, first.y * height);
        for (let i = 1; i < trailNorm.length; i++) {
          const p = trailNorm[i];
          ctx.lineTo(p.x * width, p.y * height);
        }
        ctx.stroke();
      }
    };

    const clearHandCanvas = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      fingerTrailRef.current = [];
      lastFingerNormRef.current = null;

      // ถ้าอยู่ในโหมด calibrate แล้วมือหายไป → ยกเลิก countdown
      if (isCalibratingRef.current && countdownRef.current !== 0) {
        setCountdown(0);
      }
    };

    hands.onResults((results) => {
      if (
        !results.multiHandLandmarks ||
        results.multiHandLandmarks.length === 0
      ) {
        clearHandCanvas();
        return;
      }

      const landmarks = results.multiHandLandmarks[0];

      // index fingertip = landmark 8
      const indexTip = landmarks[8];
      const nx = indexTip.x; // normalized 0–1
      const ny = indexTip.y;

      // เก็บ trail เป็น normalized พอยต์ (แสดงเป็นเส้นตามนิ้ว)
      let trail = fingerTrailRef.current;
      trail.push({ x: nx, y: ny });
      if (trail.length > 25) trail.shift();
      fingerTrailRef.current = trail;

      // วาดมือ + trail
      drawHand(landmarks, fingerTrailRef.current);

      // --------- 1) โหมด calibrate: แค่ "เห็นนิ้วชี้" ก็เริ่มนับถอยหลัง ---------
      if (isCalibratingRef.current) {
        if (countdownRef.current === 0) {
          setCountdown(5);
        }
        return; // ยัง calibrate อยู่ ไม่ควบคุมงู
      }

      // --------- 2) โหมดเล่น: ใช้ทิศการเคลื่อนที่ของนิ้วชี้ คุมงู ---------
      const last = lastFingerNormRef.current;
      lastFingerNormRef.current = { x: nx, y: ny };

      if (!last) return;

      const dx = nx - last.x;
      const dy = ny - last.y;

      const threshold = 0.03; // ต้องขยับพอสมควร

      // เลือกแกนที่ขยับมากกว่า
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > threshold) {
        // ขยับแนวนอน
        if (dx > 0) {
          // ปัดไปทางขวา
          trySetDirection({ x: 1, y: 0 });
        } else {
          // ปัดไปทางซ้าย
          trySetDirection({ x: -1, y: 0 });
        }
      } else if (Math.abs(dy) > threshold) {
        // ขยับแนวตั้ง
        if (dy > 0) {
          // มือเลื่อนลง
          trySetDirection({ x: 0, y: 1 });
        } else {
          // มือเลื่อนขึ้น
          trySetDirection({ x: 0, y: -1 });
        }
      }
    });

    navigator.mediaDevices
      .getUserMedia({ video: true })
      .then((stream) => {
        video.srcObject = stream;
        video.play();

        camera = new Camera(video, {
          onFrame: async () => {
            await hands.send({ image: video });
          },
          width: 640,
          height: 480,
        });

        camera.start();
      })
      .catch((err) => {
        console.error('Camera error', err);
      });

    return () => {
      if (camera) camera.stop();
      hands.close();
      if (video.srcObject) {
        video.srcObject.getTracks().forEach((t) => t.stop());
      }
      clearHandCanvas();
    };
  }, [showMenu]);

  // ===== UI: เมนูหลัก =====
  if (showMenu) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center p-4">
        <div className="text-center max-w-md">
          <div className="mb-6">
            <h1
              className="text-7xl font-bold text-green-500 mb-2 font-mono tracking-wider animate-pulse"
              style={{ textShadow: '0 0 20px rgba(34, 197, 94, 1)' }}
            >
              SNAKE
            </h1>
            <h2
              className="text-3xl font-bold text-yellow-400 font-mono"
              style={{ textShadow: '0 0 10px rgba(251, 191, 36, 0.8)' }}
            >
              ULTIMATE EDITION
            </h2>
          </div>

          <div
            className="bg-black/80 border-2 border-green-500 p-6 mb-6 rounded-lg"
            style={{ boxShadow: '0 0 20px rgba(34, 197, 94, 0.5)' }}
          >
            <h3 className="text-2xl text-green-400 mb-4 font-mono">
              เลือกโหมด
            </h3>

            <div className="space-y-3">
              <button
                onClick={() => handleModeChange('classic')}
                className={`w-full py-3 font-bold font-mono text-lg transition-all border-2 ${
                  gameMode === 'classic'
                    ? 'bg-green-600 text-black border-green-400'
                    : 'bg-gray-800 text-green-400 border-green-600 hover:bg-green-900'
                }`}
              >
                ⭐ คลาสสิก
              </button>

              <button
                onClick={() => handleModeChange('speed')}
                className={`w-full py-3 font-bold font-mono text-lg transition-all border-2 ${
                  gameMode === 'speed'
                    ? 'bg-yellow-600 text-black border-yellow-400'
                    : 'bg-gray-800 text-yellow-400 border-yellow-600 hover:bg-yellow-900'
                }`}
              >
                ⚡ โหมดความเร็ว
              </button>

              <button
                onClick={() => handleModeChange('walls')}
                className={`w-full py-3 font-bold font-mono text-lg transition-all border-2 ${
                  gameMode === 'walls'
                    ? 'bg-red-600 text-black border-red-400'
                    : 'bg-gray-800 text-red-400 border-red-600 hover:bg-red-900'
                }`}
              >
                🧱 โหมดกำแพง
              </button>
            </div>
          </div>

          <button
            onClick={startGame}
            className="bg-green-600 hover:bg-green-500 text-black px-12 py-4 font-bold font-mono text-xl transition-all border-2 border-green-400 mb-4 w-full"
            style={{ boxShadow: '0 0 20px rgba(34, 197, 94, 0.6)' }}
          >
            <Play className="w-6 h-6 inline mr-2" fill="currentColor" />
            เริ่มเกม
          </button>

          <div className="flex gap-2 mb-4">
            <button
              onClick={() => setIsMuted(!isMuted)}
              className="flex-1 bg-gray-700 hover:bg-gray-600 text-white px-4 py-3 font-bold font-mono transition-all border-2 border-gray-500"
            >
              {isMuted ? (
                <VolumeX className="w-5 h-5 mx-auto" />
              ) : (
                <Volume2 className="w-5 h-5 mx-auto" />
              )}
            </button>
            <button
              onClick={() => setHighScore(0)}
              className="flex-1 bg-red-700 hover:bg-red-600 text-white px-4 py-3 font-bold font-mono transition-all border-2 border-red-500"
            >
              รีเซ็ต
            </button>
          </div>

          <div className="text-green-500 font-mono text-sm space-y-1 bg-black/60 border border-green-600 p-4 rounded">
            <p>🖐 ยกนิ้วชี้ให้กล้องเห็น → ระบบจะนับถอยหลัง 5 วิ แล้วเริ่มเกม</p>
            <p>⬆ ปัดนิ้วขึ้น = งูขึ้น</p>
            <p>⬇ ปัดนิ้วลง = งูลง</p>
            <p>➡ ปัดนิ้วไปขวา = งูไปขวา</p>
            <p>⬅ ปัดนิ้วไปซ้าย = งูไปซ้าย</p>
          </div>
        </div>
      </div>
    );
  }

  // ===== UI: หน้าเกม =====
  return (
    <div className="min-h-screen bg-black flex items-center justify-center p-4">
      <div className="flex flex-col items-center">
        <div className="text-center mb-4">
          <h1
            className="text-4xl font-bold text-green-500 mb-1 font-mono"
            style={{ textShadow: '0 0 10px rgba(34, 197, 94, 0.8)' }}
          >
            SNAKE GAME
          </h1>
          <p className="text-green-400 font-mono text-xs">
            {gameMode === 'classic'
              ? '⭐ คลาสสิก'
              : gameMode === 'speed'
              ? '⚡ ความเร็ว'
              : '🧱 กำแพง'}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-4 mb-4 w-full max-w-md">
          <div
            className="text-center bg-gradient-to-br from-green-600 to-green-800 p-3 rounded-lg border-2 border-green-400"
            style={{ boxShadow: '0 0 10px rgba(34, 197, 94, 0.5)' }}
          >
            <Star
              className="w-4 h-4 mx-auto mb-1 text-yellow-300"
              fill="currentColor"
            />
            <p className="text-xs text-white font-mono mb-1">คะแนน</p>
            <p className="text-2xl font-bold text-white font-mono">{score}</p>
          </div>

          <div
            className="text-center bg-gradient-to-br from-yellow-600 to.orange-600 p-3 rounded-lg border-2 border-yellow-400"
            style={{ boxShadow: '0 0 10px rgba(251, 191, 36, 0.5)' }}
          >
            <Crown
              className="w-4 h-4 mx-auto mb-1 text-white"
              fill="currentColor"
            />
            <p className="text-xs text-white font-mono mb-1">สูงสุด</p>
            <p className="text-2xl font-bold text-white font-mono">
              {highScore}
            </p>
          </div>

          <div
            className="text-center bg-gradient-to-br from-red-600 to-pink-600 p-3 rounded-lg border-2 border-red-400"
            style={{ boxShadow: '0 0 10px rgba(239, 68, 68, 0.5)' }}
          >
            <Zap
              className="w-4 h-4 mx-auto mb-1 text-yellow-300"
              fill="currentColor"
            />
            <p className="text-xs text-white font-mono mb-1">Combo</p>
            <p className="text-2xl font-bold text-white font-mono">
              x{combo}
            </p>
          </div>
        </div>

        <div className="relative mb-4">
          <div
            className="relative bg-black mx-auto"
            style={{
              width: GRID_SIZE * CELL_SIZE + 4,
              height: GRID_SIZE * CELL_SIZE + 4,
              border: '2px solid #22c55e',
              boxShadow:
                '0 0 20px rgba(34, 197, 94, 0.5), inset 0 0 20px rgba(34, 197, 94, 0.1)',
            }}
          >
            <div
              className="absolute inset-0"
              style={{
                backgroundImage:
                  'linear-gradient(rgba(34, 197, 94, 0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(34, 197, 94, 0.1) 1px, transparent 1px)',
                backgroundSize: `${CELL_SIZE}px ${CELL_SIZE}px`,
              }}
            ></div>

            {walls.map((wall, i) => (
              <div
                key={i}
                className="absolute"
                style={{
                  left: wall.x * CELL_SIZE + 2,
                  top: wall.y * CELL_SIZE + 2,
                  width: CELL_SIZE - 4,
                  height: CELL_SIZE - 4,
                  backgroundColor: '#6b7280',
                  boxShadow: 'inset 0 0 5px rgba(0, 0, 0, 0.5)',
                }}
              />
            ))}

            {snake.map((s, i) => (
              <div
                key={i}
                className="absolute transition-all duration-150 ease-linear"
                style={{
                  left: s.x * CELL_SIZE + 2,
                  top: s.y * CELL_SIZE + 2,
                  width: CELL_SIZE - 4,
                  height: CELL_SIZE - 4,
                  backgroundColor: i === 0 ? '#4ade80' : '#22c55e',
                  borderRadius: i === 0 ? '40%' : '20%',
                  boxShadow:
                    i === 0
                      ? '0 0 15px rgba(74, 222, 128, 1), inset 0 0 8px rgba(255, 255, 255, 0.4)'
                      : '0 0 8px rgba(34, 197, 94, 0.8)',
                  zIndex: snake.length - i,
                  transform: `scale(${i === 0 ? 1.1 : 0.95})`,
                }}
              >
                {i === 0 && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="flex gap-1">
                      <div className="w-1.5 h-1.5 bg-black rounded-full" />
                      <div className="w-1.5 h-1.5 bg-black rounded-full" />
                    </div>
                  </div>
                )}
              </div>
            ))}

            <div
              className="absolute animate-pulse"
              style={{
                left: apple.x * CELL_SIZE + 2,
                top: apple.y * CELL_SIZE + 2,
                width: CELL_SIZE - 4,
                height: CELL_SIZE - 4,
                backgroundColor: '#ef4444',
                borderRadius: '40%',
                boxShadow:
                  '0 0 15px rgba(239, 68, 68, 1), inset 0 0 8px rgba(255, 255, 255, 0.4)',
              }}
            />

            {goldenApple && (
              <div
                className="absolute animate-bounce"
                style={{
                  left: goldenApple.x * CELL_SIZE + 2,
                  top: goldenApple.y * CELL_SIZE + 2,
                  width: CELL_SIZE - 4,
                  height: CELL_SIZE - 4,
                  backgroundColor: '#fbbf24',
                  borderRadius: '40%',
                  boxShadow:
                    '0 0 20px rgba(251, 191, 36, 1), inset 0 0 10px rgba(255, 255, 255, 0.6)',
                }}
              >
                <Crown
                  className="w-3 h-3 absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-white"
                  fill="currentColor"
                />
              </div>
            )}

            {particles.map((p) => (
              <div
                key={p.id}
                className="absolute rounded-full"
                style={{
                  left: p.x,
                  top: p.y,
                  width: 5,
                  height: 5,
                  backgroundColor: p.color,
                  opacity: p.life,
                  transform: `scale(${p.life})`,
                  boxShadow: `0 0 ${p.life * 8}px ${p.color}`,
                }}
              />
            ))}

            {combo > 1 && (
              <div
                className="absolute top-4 left-1/2 transform -translate-x-1/2 text-yellow-400 font-bold text-2xl font-mono animate-pulse"
                style={{ textShadow: '0 0 10px rgba(251, 191, 36, 1)' }}
              >
                COMBO x{combo}!
              </div>
            )}

            {isGameOver && (
              <div className="absolute inset-0 bg-black/90 flex items-center justify-center">
                <div
                  className="text-center border-4 border-red-500 bg-black p-8 rounded-lg"
                  style={{
                    boxShadow: '0 0 40px rgba(239, 68, 68, 0.8)',
                  }}
                >
                  <h2
                    className="text-6xl font-bold text-red-500 mb-4 font-mono animate-pulse"
                    style={{ textShadow: '0 0 20px rgba(239, 68, 68, 1)' }}
                  >
                    GAME OVER
                  </h2>
                  <p className="text-3xl text-green-400 mb-2 font-mono">
                    คะแนน
                  </p>
                  <p
                    className="text-6xl font-bold text-yellow-400 mb-6 font-mono"
                    style={{ textShadow: '0 0 15px rgba(251, 191, 36, 0.8)' }}
                  >
                    {score}
                  </p>
                  <div className="flex gap-3">
                    <button
                      onClick={startGame}
                      className="bg-green-600 hover:bg-green-500 text-black px-6 py-3 font-bold font-mono text-lg border-2 border-green-400 flex items-center gap-2"
                    >
                      <Play className="w-5 h-5" fill="currentColor" />
                      อีกครั้ง
                    </button>
                    <button
                      onClick={() => {
                        resetGame();
                        setShowMenu(true);
                      }}
                      className="bg-gray-600 hover:bg-gray-500 text-white px-6 py-3 font-mono font-bold text-lg border-2 border-gray-400 flex items-center gap-2"
                    >
                      <Home className="w-5 h-5" />
                      เมนู
                    </button>
                  </div>
                </div>
              </div>
            )}

            {isCalibrating && !isGameOver && (
              <div className="absolute inset-0 bg-black/80 flex items-center justify-center">
                <div className="text-center">
                  <p className="text-green-400 font-mono mb-2">
                    ยกนิ้วชี้ให้กล้องเห็นเพื่อเริ่มเกม
                  </p>
                  {countdown > 0 ? (
                    <>
                      <p className="text-6xl font-bold text-yellow-400 font-mono mb-2">
                        {countdown}
                      </p>
                      <p className="text-gray-300 font-mono text-sm">
                        เกมจะเริ่มอัตโนมัติ
                      </p>
                    </>
                  ) : (
                    <p className="text-gray-300 font-mono text-sm">
                      กำลังรอให้กล้องเห็นนิ้วชี้ชัด ๆ ...
                    </p>
                  )}
                </div>
              </div>
            )}

            {!isPlaying && !isGameOver && !isCalibrating && (
              <div className="absolute inset-0 bg-black/80 flex items-center justify-center">
                <div className="text-center">
                  <h2
                    className="text-5xl font-bold text-yellow-500 mb-4 font-mono animate-pulse"
                    style={{ textShadow: '0 0 15px rgba(234, 179, 8, 1)' }}
                  >
                    PAUSED
                  </h2>
                  <button
                    onClick={() => setIsPlaying(true)}
                    className="bg-green-600 hover:bg-green-500 text-black px-8 py-3 font-bold font-mono text-lg border-2 border-green-400"
                  >
                    เล่นต่อ
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* กล้อง + overlay เส้นนิ้วชี้ */}
        <div className="mb-4 text-center">
          <p className="text-green-400 font-mono text-xs mb-1">
            ✋ นิ้วชี้จะมีเส้นเขียวตาม ถ้าเห็นเส้นแปลว่าจับนิ้วได้แล้ว
          </p>
          <div className="relative w-64 h-48 mx-auto mb-3">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              className="w-full h-full border border-green-500 rounded-md bg-black object-cover"
            />
            <canvas
              ref={canvasRef}
              className="absolute inset-0 pointer-events-none"
            />
          </div>

          {/* กล่องสอนปัดนิ้ว */}
          <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-green-200 max-w-xs mx-auto">
            <div className="flex items-center gap-2 bg-green-900/30 border border-green-700/60 rounded px-2 py-1">
              <span className="text-lg">↕️</span>
              <div className="text-left">
                <div>ปัดนิ้วขึ้น / ลง</div>
                <div className="text-xs text-green-400">งูขึ้น / ลง</div>
              </div>
            </div>
            <div className="flex items-center gap-2 bg-green-900/30 border border-green-700/60 rounded px-2 py-1">
              <span className="text-lg">↔️</span>
              <div className="text-left">
                <div>ปัดนิ้วซ้าย / ขวา</div>
                <div className="text-xs text-green-400">งูซ้าย / ขวา</div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => setIsMuted(!isMuted)}
            className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 font-mono border-2 border-gray-500"
          >
            {isMuted ? (
              <VolumeX className="w-5 h-5" />
            ) : (
              <Volume2 className="w-5 h-5" />
            )}
          </button>
          <button
            onClick={() => {
              resetGame();
              setShowMenu(true);
            }}
            className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 font-mono border-2 border-gray-500"
          >
            <Home className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
