import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './styles/index.css';

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error, info) {
    console.error('Pixacity uncaught UI error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 pix-sky-bg flex items-center justify-center p-4 safe-px safe-pt safe-pb">
          <div className="pix-card rounded-3xl max-w-md w-full p-6 text-center flex flex-col items-center gap-3">
            <img
              src="./logo_transparent.png"
              alt="Pixacity"
              className="w-14 h-14 object-contain"
            />
            <h1 className="font-display text-xl font-black text-[#111111]">
              Something went wrong
            </h1>
            <p className="text-xs font-semibold text-[#475569] leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="pix-btn px-5 py-2.5 rounded-full bg-[#ffd500] text-[#111111] text-xs font-black cursor-pointer"
            >
              Reload Pixacity
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>
);
