import { useState, useRef } from 'react';

function TwisterRoulette() {
  const [rotation, setRotation] = useState(0);
  const [result, setResult] = useState<{ color: string; limb: string; side: string } | null>(null);
  const [isSpinning, setIsSpinning] = useState(false);
  const wheelRef = useRef<SVGSVGElement>(null);

  const radiusWheel = 160
  const diameterWheel = radiusWheel * 2

  // Configuration based on requirements
  const sectors = Array.from({ length: 16 }, (_, i) => {
    let colorName = '';
    let colorClass = '';
    let limb = '';
    let side = '';

    // Determine Color (cycle through 4 colors for each group)
    const colorIndex = i % 4;
    if (colorIndex === 0) {
      colorName = 'Rojo';
      colorClass = 'fill-red-500';
    } else if (colorIndex === 1) {
      colorName = 'Azul';
      colorClass = 'fill-blue-500';
    } else if (colorIndex === 2) {
      colorName = 'Verde';
      colorClass = 'fill-green-500';
    } else {
      colorName = 'Amarillo';
      colorClass = 'fill-yellow-400';
    }

    // Determine Limb/Position (blocks of 4)
    if (i < 4) {
      limb = 'Mano';
      side = 'derecha';
    } else if (i < 8) {
      limb = 'Pie';
      side = 'derecho';
    } else if (i < 12) {
      limb = 'Mano';
      side = 'izquierda';
    } else {
      limb = 'Pie';
      side = 'izquierdo';
    }

    return { index: i, colorName, colorClass, limb, side };
  });

  const spinWheel = () => {
    if (isSpinning) return;

    setIsSpinning(true);
    setResult(null);

    // Random spins between 5 and 10 full rotations (1800 to 3600 degrees)
    // Plus a random offset for the final sector
    const minSpins = 5;
    const maxSpins = 10;
    const randomSpins = Math.random() * (maxSpins - minSpins) + minSpins;
    const randomDegree = Math.floor(randomSpins * 360 + Math.random() * 360);
    
    // Add to current rotation to ensure smooth forward spinning
    // We add a large number to ensure we don't spin backwards if we just used modulo
    const newRotation = rotation + randomDegree;

    setRotation(newRotation);

    // Calculate result after animation
    // CSS transition is set to 3s, so we wait 3s
    setTimeout(() => {
      setIsSpinning(false);
      calculateResult(newRotation);
    }, 3000);
  };

  const calculateResult = (finalRotation: number) => {
    const normalizedRotation = finalRotation % 360;
    const effectiveAngle = (360 - normalizedRotation) % 360;
    const sectorAngle = 360 / 16;
    const sectorIndex = Math.floor(effectiveAngle / sectorAngle);
    
    const winningSector = sectors[sectorIndex] || sectors[0];
    setResult({
      color: winningSector.colorName,
      limb: winningSector.limb,
      side: winningSector.side
    });
  };

  return (
    <div className="flex flex-col items-center justify-center space-y-8 w-full">
      <style>{`
        @keyframes fadeInUp {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes scaleIn {
          from { transform: scale(0.8); opacity: 0; }
          to { transform: scale(1); opacity: 1; }
        }
      `}</style>
      
      <div className="relative" style={{ animation: 'scaleIn 0.6s ease-out' }}>
        {/* Pointer/Arrow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-3 z-10">
          <div className="relative">
            <div className="w-0 h-0 border-l-[15px] border-l-transparent border-r-[15px] border-r-transparent border-t-[30px] border-t-red-500 drop-shadow-lg"></div>
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[12px] border-l-transparent border-r-[12px] border-r-transparent border-t-[24px] border-t-white"></div>
          </div>
        </div>

        {/* Wheel Container */}
        <div className="relative p-3 bg-gradient-to-br from-gray-700 to-gray-900 rounded-full shadow-2xl">
          <div 
            className="rounded-full shadow-inner overflow-hidden"
            style={{
              height: diameterWheel,
              width: diameterWheel,
              transform: `rotate(${rotation}deg)`,
              transition: isSpinning ? 'transform 3s cubic-bezier(0.25, 0.1, 0.25, 1)' : 'none'
            }}
          >
            <svg 
              viewBox={`0 0 ${diameterWheel} ${diameterWheel}`} 
              className="w-full h-full"
              ref={wheelRef}
            >
              <circle cx={radiusWheel} cy={radiusWheel} r={radiusWheel} fill="#f9fafb" />

              {sectors.map((sector) => {
                const angle = sector.index * 22.5 + 11.25;
                const radius = radiusWheel * 0.15;
                const rad = (angle - 90) * (Math.PI / 180);
                const dist = radiusWheel * 0.8;
                const cx = radiusWheel + dist * Math.cos(rad);
                const cy = radiusWheel + dist * Math.sin(rad);
                
                return (
                  <g key={sector.index}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={radius}
                      className={`${sector.colorClass} stroke-white stroke-[3]`}
                      filter="url(#shadow)"
                    />
                  </g>
                );
              })}

              {[0, 4, 8, 12].map((i) => {
                const angle = (i * 360) / 16;
                const rad = (angle - 90) * (Math.PI / 180);
                const x2 = radiusWheel + radiusWheel * Math.cos(rad);
                const y2 = radiusWheel + radiusWheel * Math.sin(rad);
                return (
                  <line
                    key={`sep-${i}`}
                    x1={radiusWheel}
                    y1={radiusWheel}
                    x2={x2}
                    y2={y2}
                    className="stroke-gray-400 stroke-[3]"
                    opacity="0.5"
                  />
                );
              })}

              {[
                { icon: '✋', angle: 45, label: 'D' },   // Mano derecha
                { icon: '🦶', angle: 135, label: 'D' },  // Pie derecho
                { icon: '✋', angle: 225, label: 'I' },  // Mano izquierda
                { icon: '🦶', angle: 315, label: 'I' },  // Pie izquierdo
              ].map((item, i) => {
                const rad = (item.angle - 90) * (Math.PI / 180);
                const radius = radiusWheel * 0.42;
                const x = radiusWheel + radius * Math.cos(rad);
                const y = radiusWheel + radius * Math.sin(rad);
                const textSize = radiusWheel * 0.3;
                return (
                  <g key={`icon-group-${i}`}>
                    <text
                      x={x}
                      y={y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize={textSize}
                      transform={`rotate(${item.angle}, ${x}, ${y})`}
                      className="pointer-events-none select-none drop-shadow-sm"
                    >
                      {item.icon}
                    </text>
                  </g>
                );
              })}

              <circle cx={radiusWheel} cy={radiusWheel} r={radiusWheel * 0.22} fill="white" className="drop-shadow-md" />
              <circle cx={radiusWheel} cy={radiusWheel} r={radiusWheel * 0.18} fill="url(#centerGradient)" />
              
              <defs>
                <radialGradient id="centerGradient">
                  <stop offset="0%" stopColor="#3b82f6" />
                  <stop offset="100%" stopColor="#06b6d4" />
                </radialGradient>
              </defs>
            </svg>
          </div>
        </div>
      </div>

      <div className="flex flex-col items-center space-y-6 w-full">
        <button
          onClick={spinWheel}
          disabled={isSpinning}
          className={`
            relative overflow-hidden px-12 py-4 rounded-full text-white font-black text-xl shadow-xl transition-all transform active:scale-95
            ${isSpinning 
              ? 'bg-gray-400 cursor-not-allowed scale-95' 
              : 'bg-gradient-to-r from-blue-600 via-cyan-500 to-blue-400 hover:shadow-2xl hover:scale-105'}
          `}
        >
          <span className="relative z-10 flex items-center gap-3">
            {isSpinning ? (
              <>
                <svg className="animate-spin h-5 w-5" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                GIRANDO...
              </>
            ) : (
              <>
                🎯 GIRAR RULETA
              </>
            )}
          </span>
          {!isSpinning && (
            <div className="absolute inset-0 bg-white opacity-0 hover:opacity-20 transition-opacity"></div>
          )}
        </button>

        <div className="min-h-[150px] flex items-center justify-center w-full">
          {result ? (
            <div className="text-center bg-gradient-to-br from-gray-50 to-gray-100 rounded-2xl p-6 shadow-lg border-2 border-gray-200 w-full" style={{ animation: 'fadeInUp 0.5s ease-out forwards' }}>
              <p className="text-gray-500 text-xs uppercase tracking-widest mb-2 font-semibold">🎲 Próximo Movimiento</p>
              <div className="flex items-center justify-center gap-3 mb-3">
                <div className="text-5xl">
                  {result.limb === 'Mano' ? '✋' : '🦶'}
                </div>
                <div className="flex flex-col items-start">
                  <div className="text-2xl font-black text-gray-800 leading-tight">
                    {result.limb}
                  </div>
                  <div className="text-3xl font-bold text-blue-600">
                    {result.side}
                  </div>
                </div>
              </div>
              <div className={`inline-flex items-center gap-2 text-xl font-bold px-6 py-2 rounded-full text-white shadow-md
                ${result.color === 'Rojo' ? 'bg-red-500' : 
                  result.color === 'Amarillo' ? 'bg-yellow-400' : 
                  result.color === 'Verde' ? 'bg-green-500' : 'bg-blue-500'}`
              }>
                <div className="w-4 h-4 bg-white rounded-full"></div>
                {result.color}
              </div>
            </div>
          ) : (
            <div className="text-center text-gray-400 italic px-6 py-4">
              <p className="text-lg">Presiona el botón para comenzar</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default TwisterRoulette;
