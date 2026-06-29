@import "tailwindcss";

@keyframes bounce-subtle {
  0%, 100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-4px);
  }
}

@keyframes swing {
  0%, 100% { transform: rotate(0deg); }
  20% { transform: rotate(15deg); }
  40% { transform: rotate(-10deg); }
  60% { transform: rotate(5deg); }
  80% { transform: rotate(-5deg); }
}

@keyframes scale-up {
  from {
    opacity: 0;
    transform: scale(0.95);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

.animate-bounce-subtle {
  animation: bounce-subtle 3s ease-in-out infinite;
}

.animate-swing {
  animation: swing 1.5s ease-in-out infinite;
}

.animate-scale-up {
  animation: scale-up 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

/* Custom slider thumb styles to match dashboard */
input[type="range"]::-webkit-slider-thumb {
  border-radius: 9999px;
  background: #f59e0b;
  border: 2px solid #ffffff;
  box-shadow: 0 0 10px rgba(245, 158, 11, 0.4);
}

input[type="range"]::-moz-range-thumb {
  border-radius: 9999px;
  background: #f59e0b;
  border: 2px solid #ffffff;
  box-shadow: 0 0 10px rgba(245, 158, 11, 0.4);
}
