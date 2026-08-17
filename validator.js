/**
 * FormValidator - Modern, Extensible Client-Side Form Validation Engine
 * 
 * Features:
 * - Schema-driven validation rules (sync & async)
 * - Real-time password entropy & requirement analysis
 * - Debounced asynchronous validation (e.g., username availability)
 * - Accessible state management (ARIA updates)
 * - Form event hooks & state subscription
 */

class FormValidator {
  constructor(formElement, schema = {}, options = {}) {
    if (!(formElement instanceof HTMLFormElement)) {
      throw new Error('FormValidator requires a valid HTMLFormElement instance.');
    }

    this.form = formElement;
    this.schema = schema;
    this.options = {
      validateOnInput: true,
      validateOnBlur: true,
      debounceTime: 350,
      onStateChange: null,
      ...options
    };

    // Form state representation
    this.state = {
      values: {},
      errors: {},
      validating: {},
      touched: {},
      isDirty: false,
      isValid: false
    };

    // Debounce timer registry
    this.debounceTimers = {};

    this.init();
  }

  /**
   * Initialize fields, attach event listeners and accessibility attributes
   */
  init() {
    // Disable native HTML5 validation tooltips to control UX
    this.form.setAttribute('novalidate', 'true');

    Object.keys(this.schema).forEach(fieldName => {
      const input = this.getFieldElement(fieldName);
      if (!input) return;

      this.state.values[fieldName] = this.getFieldValue(input);
      this.state.errors[fieldName] = null;
      this.state.validating[fieldName] = false;
      this.state.touched[fieldName] = false;

      // Setup ARIA attributes
      const errorElem = this.getFeedbackElement(fieldName);
      if (errorElem && !errorElem.id) {
        errorElem.id = `${fieldName}-error-feedback`;
        input.setAttribute('aria-describedby', errorElem.id);
      }
      input.setAttribute('aria-invalid', 'false');

      // Bind input events
      if (this.options.validateOnInput) {
        input.addEventListener('input', () => {
          this.state.isDirty = true;
          this.state.values[fieldName] = this.getFieldValue(input);
          
          if (this.schema[fieldName].isAsync) {
            this.handleDebouncedAsyncValidation(fieldName);
          } else {
            this.validateField(fieldName);
          }
          this.notifyStateChange();
        });
      }

      // Bind blur events
      if (this.options.validateOnBlur) {
        input.addEventListener('blur', () => {
          this.state.touched[fieldName] = true;
          this.state.values[fieldName] = this.getFieldValue(input);
          this.validateField(fieldName);
          this.notifyStateChange();
        });
      }

      // Special handling for checkboxes & selects
      if (input.type === 'checkbox' || input.tagName === 'SELECT') {
        input.addEventListener('change', () => {
          this.state.touched[fieldName] = true;
          this.state.isDirty = true;
          this.state.values[fieldName] = this.getFieldValue(input);
          this.validateField(fieldName);
          this.notifyStateChange();
        });
      }
    });

    this.updateFormValidityState();
  }

  /**
   * Helper to retrieve field DOM element
   */
  getFieldElement(fieldName) {
    return this.form.elements[fieldName] || this.form.querySelector(`[name="${fieldName}"]`);
  }

  /**
   * Helper to retrieve container form-group element
   */
  getGroupElement(fieldName) {
    const input = this.getFieldElement(fieldName);
    return input ? input.closest('.form-group') : null;
  }

  /**
   * Helper to retrieve error feedback message DOM element
   */
  getFeedbackElement(fieldName) {
    const group = this.getGroupElement(fieldName);
    return group ? group.querySelector('.error-feedback') : null;
  }

  /**
   * Retrieve normalized value from input element
   */
  getFieldValue(input) {
    if (!input) return '';
    if (input.type === 'checkbox') return input.checked;
    if (input.type === 'radio') {
      const checked = this.form.querySelector(`input[name="${input.name}"]:checked`);
      return checked ? checked.value : '';
    }
    return input.value.trim();
  }

  /**
   * Validate a specific field against its defined schema rules
   */
  async validateField(fieldName) {
    const fieldRules = this.schema[fieldName];
    if (!fieldRules) return true;

    const input = this.getFieldElement(fieldName);
    const value = this.getFieldValue(input);
    this.state.values[fieldName] = value;

    // Reset previous error
    let errorMessage = null;

    // 1. Required rule
    if (fieldRules.required) {
      const isRequiredMet = typeof value === 'boolean' ? value : (value !== '' && value !== null && value !== undefined);
      if (!isRequiredMet) {
        errorMessage = fieldRules.requiredMessage || 'This field is required.';
      }
    }

    // If field is empty and not required, pass validation unless required
    if (!errorMessage && value) {
      // 2. Minimum length rule
      if (fieldRules.minLength && typeof value === 'string' && value.length < fieldRules.minLength) {
        errorMessage = fieldRules.minLengthMessage || `Must be at least ${fieldRules.minLength} characters.`;
      }

      // 3. Maximum length rule
      if (!errorMessage && fieldRules.maxLength && typeof value === 'string' && value.length > fieldRules.maxLength) {
        errorMessage = fieldRules.maxLengthMessage || `Cannot exceed ${fieldRules.maxLength} characters.`;
      }

      // 4. Pattern / Regex rule
      if (!errorMessage && fieldRules.pattern && !fieldRules.pattern.test(value)) {
        errorMessage = fieldRules.patternMessage || 'Invalid format.';
      }

      // 5. Cross-field match rule (e.g. Confirm Password)
      if (!errorMessage && fieldRules.matchField) {
        const targetValue = this.getFieldValue(this.getFieldElement(fieldRules.matchField));
        if (value !== targetValue) {
          errorMessage = fieldRules.matchMessage || 'Values do not match.';
        }
      }

      // 6. Custom synchronous validator function
      if (!errorMessage && typeof fieldRules.custom === 'function') {
        const customResult = fieldRules.custom(value, this.state.values);
        if (customResult !== true) {
          errorMessage = typeof customResult === 'string' ? customResult : 'Invalid value.';
        }
      }

      // 7. Async validator function
      if (!errorMessage && typeof fieldRules.asyncValidator === 'function') {
        this.setFieldValidating(fieldName, true);
        try {
          const asyncResult = await fieldRules.asyncValidator(value, this.state.values);
          if (asyncResult !== true) {
            errorMessage = typeof asyncResult === 'string' ? asyncResult : 'Validation failed.';
          }
        } catch (err) {
          errorMessage = 'Validation service unavailable.';
        } finally {
          this.setFieldValidating(fieldName, false);
        }
      }
    }

    this.state.errors[fieldName] = errorMessage;
    this.updateFieldUI(fieldName, errorMessage);
    this.updateFormValidityState();

    return !errorMessage;
  }

  /**
   * Handle debounced async validation to avoid excessive evaluations
   */
  handleDebouncedAsyncValidation(fieldName) {
    if (this.debounceTimers[fieldName]) {
      clearTimeout(this.debounceTimers[fieldName]);
    }

    this.setFieldValidating(fieldName, true);
    this.debounceTimers[fieldName] = setTimeout(() => {
      this.validateField(fieldName);
    }, this.options.debounceTime);
  }

  /**
   * Set field visual validating / loading state
   */
  setFieldValidating(fieldName, isValidating) {
    this.state.validating[fieldName] = isValidating;
    const group = this.getGroupElement(fieldName);
    if (group) {
      if (isValidating) {
        group.classList.add('is-validating');
      } else {
        group.classList.remove('is-validating');
      }
    }
  }

  /**
   * Update the visual UI state (borders, feedback text, status icons, ARIA)
   */
  updateFieldUI(fieldName, errorMessage) {
    const input = this.getFieldElement(fieldName);
    const group = this.getGroupElement(fieldName);
    const feedback = this.getFeedbackElement(fieldName);
    const value = this.state.values[fieldName];

    if (!group) return;

    if (errorMessage) {
      group.classList.remove('is-valid');
      group.classList.add('is-invalid');
      if (input) input.setAttribute('aria-invalid', 'true');
      if (feedback) {
        feedback.textContent = errorMessage;
      }
    } else if (value && (typeof value !== 'string' || value.length > 0)) {
      group.classList.remove('is-invalid');
      group.classList.add('is-valid');
      if (input) input.setAttribute('aria-invalid', 'false');
      if (feedback) feedback.textContent = '';
    } else {
      // Empty and untouched / unrequired
      group.classList.remove('is-valid', 'is-invalid');
      if (input) input.setAttribute('aria-invalid', 'false');
      if (feedback) feedback.textContent = '';
    }
  }

  /**
   * Recompute overall form validity state
   */
  updateFormValidityState() {
    const hasErrors = Object.values(this.state.errors).some(err => err !== null);
    const hasRequiredUnmet = Object.keys(this.schema).some(fieldName => {
      const rule = this.schema[fieldName];
      const val = this.state.values[fieldName];
      if (rule.required) {
        return typeof val === 'boolean' ? !val : (!val || val.length === 0);
      }
      return false;
    });

    this.state.isValid = !hasErrors && !hasRequiredUnmet;
    this.notifyStateChange();
  }

  /**
   * Validate all form fields simultaneously (typically called on form submit)
   */
  async validateAll() {
    const fieldPromises = Object.keys(this.schema).map(fieldName => {
      this.state.touched[fieldName] = true;
      return this.validateField(fieldName);
    });

    const results = await Promise.all(fieldPromises);
    const allValid = results.every(res => res === true);

    if (!allValid) {
      this.triggerShakeEffect();
      this.focusFirstInvalidField();
    }

    return allValid;
  }

  /**
   * Trigger modern shake keyframe on invalid form submission attempt
   */
  triggerShakeEffect() {
    this.form.classList.remove('shake-animation');
    // Force reflow
    void this.form.offsetWidth;
    this.form.classList.add('shake-animation');
  }

  /**
   * Focus the first invalid field for improved accessibility
   */
  focusFirstInvalidField() {
    const firstInvalidField = Object.keys(this.state.errors).find(k => this.state.errors[k]);
    if (firstInvalidField) {
      const elem = this.getFieldElement(firstInvalidField);
      if (elem && typeof elem.focus === 'function') {
        elem.focus();
      }
    }
  }

  /**
   * Reset form values and UI states
   */
  reset() {
    this.form.reset();
    Object.keys(this.schema).forEach(fieldName => {
      this.state.values[fieldName] = '';
      this.state.errors[fieldName] = null;
      this.state.validating[fieldName] = false;
      this.state.touched[fieldName] = false;

      const group = this.getGroupElement(fieldName);
      if (group) {
        group.classList.remove('is-valid', 'is-invalid', 'is-validating');
      }

      const input = this.getFieldElement(fieldName);
      if (input) input.setAttribute('aria-invalid', 'false');

      const feedback = this.getFeedbackElement(fieldName);
      if (feedback) feedback.textContent = '';
    });

    this.state.isDirty = false;
    this.state.isValid = false;
    this.notifyStateChange();
  }

  /**
   * Notify subscriber callbacks of state modifications
   */
  notifyStateChange() {
    if (typeof this.options.onStateChange === 'function') {
      this.options.onStateChange({ ...this.state });
    }
  }

  /**
   * Password strength & entropy calculation utility
   */
  static evaluatePasswordStrength(password) {
    if (!password) {
      return {
        score: 0,
        label: 'None',
        color: '#6b7280',
        criteria: {
          hasMinLength: false,
          hasUppercase: false,
          hasLowercase: false,
          hasNumber: false,
          hasSpecial: false
        }
      };
    }

    const criteria = {
      hasMinLength: password.length >= 8,
      hasUppercase: /[A-Z]/.test(password),
      hasLowercase: /[a-z]/.test(password),
      hasNumber: /[0-9]/.test(password),
      hasSpecial: /[^A-Za-z0-9]/.test(password)
    };

    let metCount = Object.values(criteria).filter(Boolean).length;
    let score = (metCount / 5) * 100;
    let label = 'Weak';
    let color = '#ef4444'; // Red

    if (score >= 80) {
      label = 'Very Strong';
      color = '#10b981'; // Green
    } else if (score >= 60) {
      label = 'Strong';
      color = '#3b82f6'; // Blue
    } else if (score >= 40) {
      label = 'Medium';
      color = '#f59e0b'; // Amber
    } else {
      label = 'Weak';
      color = '#ef4444'; // Red
    }

    return { score, label, color, criteria };
  }
}
