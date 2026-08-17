/**
 * App Controller & UI Logic
 * Integrates FormValidator with UI interactions, confetti, theme toggle, and debug drawer.
 */

document.addEventListener('DOMContentLoaded', () => {
  const formElement = document.getElementById('registration-form');
  const themeToggleBtn = document.getElementById('btn-theme-toggle');
  const fillDemoBtn = document.getElementById('btn-fill-demo');
  const resetBtn = document.getElementById('btn-reset');
  const debugDrawer = document.getElementById('debug-drawer');
  const debugToggle = document.getElementById('debug-toggle');
  const debugJson = document.getElementById('debug-json');
  const debugStatusPill = document.getElementById('debug-status-pill');
  const successModal = document.getElementById('success-modal');
  const modalCloseBtn = document.getElementById('btn-modal-close');
  const modalPayloadPreview = document.getElementById('modal-payload-preview');

  // Password elements
  const passwordInput = document.getElementById('password');
  const confirmPasswordInput = document.getElementById('confirmPassword');
  const togglePassBtn = document.getElementById('toggle-password-visibility');
  const toggleConfirmBtn = document.getElementById('toggle-confirm-visibility');
  const strengthBar = document.getElementById('strength-bar');
  const strengthText = document.getElementById('strength-text');
  const strengthPercent = document.getElementById('strength-percent');

  const critLength = document.getElementById('crit-length');
  const critUpper = document.getElementById('crit-upper');
  const critLower = document.getElementById('crit-lower');
  const critNumber = document.getElementById('crit-number');
  const critSpecial = document.getElementById('crit-special');

  // Simulated server list of already taken usernames
  const TAKEN_USERNAMES = ['admin', 'root', 'alex', 'test', 'moderator', 'system', 'developer', 'user'];

  // =========================================================================
  // Validation Rules Schema Definition
  // =========================================================================
  const validationSchema = {
    fullName: {
      required: true,
      requiredMessage: 'Full name is required.',
      minLength: 3,
      minLengthMessage: 'Full name must contain at least 3 characters.',
      pattern: /^[a-zA-Z\s'-]+$/,
      patternMessage: 'Full name can only contain letters, spaces, hyphens, and apostrophes.'
    },

    username: {
      required: true,
      requiredMessage: 'Username is required.',
      minLength: 3,
      minLengthMessage: 'Username must be at least 3 characters.',
      maxLength: 16,
      maxLengthMessage: 'Username cannot exceed 16 characters.',
      pattern: /^[a-zA-Z0-9_]+$/,
      patternMessage: 'Username can only contain letters, numbers, and underscores.',
      isAsync: true,
      asyncValidator: async (value) => {
        // Simulate network latency
        await new Promise(resolve => setTimeout(resolve, 500));
        const normalized = value.toLowerCase().trim();
        if (TAKEN_USERNAMES.includes(normalized)) {
          return `Username "${value}" is already taken. Try another.`;
        }
        return true;
      }
    },

    email: {
      required: true,
      requiredMessage: 'Email address is required.',
      pattern: /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/,
      patternMessage: 'Please enter a valid email address (e.g. name@domain.com).'
    },

    phone: {
      required: true,
      requiredMessage: 'Phone number is required.',
      pattern: /^[\+]?[(]?[0-9]{3}[)]?[-\s\.]?[0-9]{3}[-\s\.]?[0-9]{4,6}$/,
      patternMessage: 'Please enter a valid phone number (minimum 10 digits).'
    },

    dob: {
      required: true,
      requiredMessage: 'Date of birth is required.',
      custom: (value) => {
        if (!value) return true;
        const birthDate = new Date(value);
        const today = new Date();
        if (isNaN(birthDate.getTime())) return 'Invalid date format.';
        if (birthDate > today) return 'Date of birth cannot be in the future.';

        // Age calculation
        let age = today.getFullYear() - birthDate.getFullYear();
        const m = today.getMonth() - birthDate.getMonth();
        if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
          age--;
        }

        if (age < 18) {
          return `You must be at least 18 years old to register (Current age: ${age}).`;
        }
        return true;
      }
    },

    country: {
      required: true,
      requiredMessage: 'Please select your country / region.'
    },

    password: {
      required: true,
      requiredMessage: 'Password is required.',
      minLength: 8,
      minLengthMessage: 'Password must be at least 8 characters long.',
      custom: (value) => {
        if (!value) return true;
        const { criteria } = FormValidator.evaluatePasswordStrength(value);
        if (!criteria.hasUppercase) return 'Must include at least one uppercase letter.';
        if (!criteria.hasLowercase) return 'Must include at least one lowercase letter.';
        if (!criteria.hasNumber) return 'Must include at least one number.';
        if (!criteria.hasSpecial) return 'Must include at least one special character.';
        return true;
      }
    },

    confirmPassword: {
      required: true,
      requiredMessage: 'Please confirm your password.',
      matchField: 'password',
      matchMessage: 'Passwords do not match.'
    },

    terms: {
      required: true,
      requiredMessage: 'You must accept the Terms of Service & Privacy Policy.'
    }
  };

  // =========================================================================
  // Initialize Validator Engine
  // =========================================================================
  const validator = new FormValidator(formElement, validationSchema, {
    validateOnInput: true,
    validateOnBlur: true,
    debounceTime: 300,
    onStateChange: (state) => {
      updateDebugInspector(state);
    }
  });

  // =========================================================================
  // Real-time Password Strength Visualizer & Checklist
  // =========================================================================
  function updatePasswordStrengthVisuals(password) {
    const { score, label, color, criteria } = FormValidator.evaluatePasswordStrength(password);

    // Update Progress bar & labels
    strengthBar.style.width = `${score}%`;
    strengthBar.style.backgroundColor = color;
    strengthText.textContent = label;
    strengthText.style.color = color;
    strengthPercent.textContent = `${Math.round(score)}%`;

    // Update Checklist items
    updateCriteriaItem(critLength, criteria.hasMinLength);
    updateCriteriaItem(critUpper, criteria.hasUppercase);
    updateCriteriaItem(critLower, criteria.hasLowercase);
    updateCriteriaItem(critNumber, criteria.hasNumber);
    updateCriteriaItem(critSpecial, criteria.hasSpecial);
  }

  function updateCriteriaItem(element, isMet) {
    if (!element) return;
    const icon = element.querySelector('.criteria-icon');
    if (isMet) {
      element.classList.add('met');
      if (icon) icon.textContent = '✓';
    } else {
      element.classList.remove('met');
      if (icon) icon.textContent = '○';
    }
  }

  passwordInput.addEventListener('input', (e) => {
    updatePasswordStrengthVisuals(e.target.value);
    // If confirm password has value, revalidate match
    if (confirmPasswordInput.value) {
      validator.validateField('confirmPassword');
    }
  });

  // =========================================================================
  // Password Visibility Toggles
  // =========================================================================
  function setupPasswordToggle(button, input) {
    if (!button || !input) return;
    button.addEventListener('click', () => {
      const isPassword = input.type === 'password';
      input.type = isPassword ? 'text' : 'password';
      button.textContent = isPassword ? '🙈' : '👁️';
    });
  }

  setupPasswordToggle(togglePassBtn, passwordInput);
  setupPasswordToggle(toggleConfirmBtn, confirmPasswordInput);

  // =========================================================================
  // Form Submission Handler
  // =========================================================================
  formElement.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const submitBtn = document.getElementById('btn-submit');
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span>Validating...</span> ⏳';

    const isValid = await validator.validateAll();
    
    submitBtn.disabled = false;
    submitBtn.innerHTML = '<span>Create Account</span> →';

    if (isValid) {
      // Build safe sanitized preview payload (mask password)
      const payload = {
        fullName: validator.state.values.fullName,
        username: validator.state.values.username,
        email: validator.state.values.email,
        phone: validator.state.values.phone,
        dob: validator.state.values.dob,
        country: validator.state.values.country,
        passwordMasked: '•'.repeat(validator.state.values.password.length),
        termsAccepted: validator.state.values.terms,
        validatedAt: new Date().toISOString()
      };

      modalPayloadPreview.textContent = JSON.stringify(payload, null, 2);
      successModal.classList.add('active');
      launchConfetti();
    }
  });

  // =========================================================================
  // Modal Actions
  // =========================================================================
  modalCloseBtn.addEventListener('click', () => {
    successModal.classList.remove('active');
  });

  successModal.addEventListener('click', (e) => {
    if (e.target === successModal) {
      successModal.classList.remove('active');
    }
  });

  // =========================================================================
  // Demo Data Filler
  // =========================================================================
  fillDemoBtn.addEventListener('click', () => {
    const demoData = {
      fullName: 'Sarah Jenkins',
      username: 'sarah_tech',
      email: 'sarah.jenkins@example.io',
      phone: '+1 555-839-2019',
      dob: '1998-05-14',
      country: 'US',
      password: 'SuperSecretPass#2026',
      confirmPassword: 'SuperSecretPass#2026',
      terms: true
    };

    Object.keys(demoData).forEach(key => {
      const elem = validator.getFieldElement(key);
      if (elem) {
        if (elem.type === 'checkbox') {
          elem.checked = demoData[key];
        } else {
          elem.value = demoData[key];
        }
      }
    });

    updatePasswordStrengthVisuals(demoData.password);
    validator.validateAll();
  });

  // =========================================================================
  // Reset Form
  // =========================================================================
  resetBtn.addEventListener('click', () => {
    validator.reset();
    updatePasswordStrengthVisuals('');
  });

  // =========================================================================
  // Debug Inspector Accordion & Form State Viewer
  // =========================================================================
  debugToggle.addEventListener('click', () => {
    debugDrawer.classList.toggle('open');
  });

  function updateDebugInspector(state) {
    if (!debugJson || !debugStatusPill) return;

    if (state.isValid) {
      debugStatusPill.textContent = 'State: Valid ✓';
      debugStatusPill.style.color = '#10b981';
      debugStatusPill.style.borderColor = 'rgba(16, 185, 129, 0.4)';
    } else {
      debugStatusPill.textContent = 'State: Invalid ✗';
      debugStatusPill.style.color = '#ef4444';
      debugStatusPill.style.borderColor = 'rgba(239, 68, 68, 0.4)';
    }

    const cleanValues = { ...state.values };
    if (cleanValues.password) cleanValues.password = '••••••••';
    if (cleanValues.confirmPassword) cleanValues.confirmPassword = '••••••••';

    debugJson.textContent = JSON.stringify({
      isDirty: state.isDirty,
      isValid: state.isValid,
      errors: state.errors,
      validating: state.validating,
      touched: state.touched,
      values: cleanValues
    }, null, 2);
  }

  // =========================================================================
  // Theme Toggle (Dark / Light) with Persistence
  // =========================================================================
  const savedTheme = localStorage.getItem('app-theme') || 'dark';
  applyTheme(savedTheme);

  themeToggleBtn.addEventListener('click', () => {
    const currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    applyTheme(newTheme);
  });

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('app-theme', theme);
    const themeIcon = document.getElementById('theme-icon');
    const themeText = document.getElementById('theme-text');
    if (theme === 'dark') {
      themeIcon.textContent = '☀️';
      themeText.textContent = 'Light';
    } else {
      themeIcon.textContent = '🌙';
      themeText.textContent = 'Dark';
    }
  }

  // =========================================================================
  // Confetti Particle Physics Simulation
  // =========================================================================
  function launchConfetti() {
    const canvas = document.getElementById('confetti-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    let width = canvas.width = window.innerWidth;
    let height = canvas.height = window.innerHeight;

    const particles = [];
    const colors = ['#6366f1', '#8b5cf6', '#d946ef', '#10b981', '#38bdf8', '#f59e0b'];

    for (let i = 0; i < 90; i++) {
      particles.push({
        x: width / 2,
        y: height / 2,
        vx: (Math.random() - 0.5) * 16,
        vy: (Math.random() - 0.8) * 16,
        size: Math.random() * 8 + 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * 360,
        rotationSpeed: (Math.random() - 0.5) * 10,
        gravity: 0.35,
        opacity: 1
      });
    }

    let animationFrame;
    function render() {
      ctx.clearRect(0, 0, width, height);

      let alive = false;
      particles.forEach(p => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.rotation += p.rotationSpeed;
        p.opacity -= 0.008;

        if (p.opacity > 0) {
          alive = true;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate((p.rotation * Math.PI) / 180);
          ctx.fillStyle = p.color;
          ctx.globalAlpha = Math.max(0, p.opacity);
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
          ctx.restore();
        }
      });

      if (alive) {
        animationFrame = requestAnimationFrame(render);
      } else {
        ctx.clearRect(0, 0, width, height);
        cancelAnimationFrame(animationFrame);
      }
    }

    render();
  }

  // Initial debug inspector state
  updateDebugInspector(validator.state);
});
