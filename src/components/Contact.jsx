import React, { useEffect, useRef, useState } from 'react'
import { API_BASE_URL } from '../config/siteConfig'
import { api } from '../utils/apiClient'

export default function Contact() {
  const [form, setForm] = useState({ name: '', phone: '', projectType: '', callRequestDate: '', callRequestTime: '', message: '', company_website: '' })
  const [errors, setErrors] = useState({})
  const [submitted, setSubmitted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [slowNotice, setSlowNotice] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const warmedUpRef = useRef(false)

  const warmUpServer = () => {
    if (warmedUpRef.current) return
    warmedUpRef.current = true
    const base = API_BASE_URL.replace(/\/$/, '')
    fetch(`${base}/health`, { method: 'GET', mode: 'cors', credentials: 'omit' }).catch(() => {
      // Allow retry if initial wakeup ping fails
      warmedUpRef.current = false
    })
  }

  useEffect(() => {
    if (!submitting) {
      setSlowNotice(false)
      return
    }
    const timer = setTimeout(() => setSlowNotice(true), 3500)
    return () => clearTimeout(timer)
  }, [submitting])

  const validate = () => {
    const errs = {}
    if (!form.name.trim()) errs.name = 'Please enter your name.'
    if (!form.phone.trim() || !/^\d{10}$/.test(form.phone)) {
      errs.phone = 'Please enter a valid 10-digit phone number.'
    }
    if (!form.projectType.trim()) {
      errs.projectType = 'Please specify the project type.'
    }
    if (!form.callRequestDate || !form.callRequestTime) {
      errs.callRequestTime = 'Please select a preferred call date and time.'
    }
    return errs
  }

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value })
    setErrors({ ...errors, [e.target.name]: '' })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitError('')
    const errs = validate()
    if (Object.keys(errs).length > 0) {
      setErrors(errs)
      return
    }
    
    try {
      setSubmitting(true)

      await api.post('/api/v1/public/leads', {
        name: form.name.trim(),
        phone: form.phone.trim(),
        projectType: form.projectType.trim(),
        callRequestDate: form.callRequestDate,
        callRequestTime: form.callRequestTime,
        message: form.message.trim() || null,
        source: 'website_contact',
        company_website: form.company_website,
      })

      setSubmitted(true)
    } catch (error) {
      console.error('Submit Error:', error)
      setSubmitError(error.message || 'Could not submit your request. Please try again or contact us directly.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section id="contact" className="py-12 md:py-16 bg-white dark:bg-slate-950 transition-colors duration-300">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 grid md:grid-cols-2 gap-12 items-start">
        {/* Left: Info */}
        <div>
          <p className="text-primary font-semibold text-sm uppercase tracking-widest mb-2">Get In Touch</p>
          <h2 className="section-title text-left text-secondary dark:text-white transition-colors duration-300">Ready to Transform Your Business?</h2>
          <p className="text-gray-500 dark:text-slate-400 mb-8 leading-relaxed transition-colors duration-300">
            Fill in the form and we'll get back to you within a few hours. Let's discuss how our technology solutions can accelerate your growth.
          </p>

          <div className="space-y-6 mt-8 hidden md:block">
            <h3 className="text-secondary dark:text-white font-bold text-lg transition-colors duration-300">What happens next?</h3>
            <div className="flex gap-4 items-start">
              <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-primary/20 flex items-center justify-center flex-shrink-0 mt-0.5 transition-colors duration-300">
                <span className="text-primary font-bold text-sm">1</span>
              </div>
              <div>
                <h4 className="text-secondary dark:text-white font-semibold transition-colors duration-300">We schedule a call</h4>
                <p className="text-sm text-gray-500 dark:text-slate-400 mt-1 transition-colors duration-300">We'll reach out at your requested time to understand your exact needs.</p>
              </div>
            </div>
            
            <div className="flex gap-4 items-start">
              <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-primary/20 flex items-center justify-center flex-shrink-0 mt-0.5 transition-colors duration-300">
                <span className="text-primary font-bold text-sm">2</span>
              </div>
              <div>
                <h4 className="text-secondary dark:text-white font-semibold transition-colors duration-300">Get a custom strategy</h4>
                <p className="text-sm text-gray-500 dark:text-slate-400 mt-1 transition-colors duration-300">We'll provide a free proposal and a clear timeline for your project.</p>
              </div>
            </div>

            <div className="flex gap-4 items-start">
              <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-primary/20 flex items-center justify-center flex-shrink-0 mt-0.5 transition-colors duration-300">
                <span className="text-primary font-bold text-sm">3</span>
              </div>
              <div>
                <h4 className="text-secondary dark:text-white font-semibold transition-colors duration-300">Launch & Scale</h4>
                <p className="text-sm text-gray-500 dark:text-slate-400 mt-1 transition-colors duration-300">We build your solution and help your business grow effortlessly.</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Form */}
        <div className="card bg-white dark:bg-slate-900 border border-transparent dark:border-white/10 shadow-xl transition-colors duration-300">
          {submitted ? (
            <div className="text-center py-8">
              <div className="w-16 h-16 bg-green-50 dark:bg-emerald-500/20 rounded-full flex items-center justify-center mx-auto mb-4 transition-colors duration-300">
                <svg className="w-8 h-8 text-accent dark:text-emerald-400 transition-colors duration-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h3 className="text-xl font-bold text-secondary dark:text-white mb-2 transition-colors duration-300">Success!</h3>
              <p className="text-gray-500 dark:text-slate-400 mb-4 transition-colors duration-300">
                Your request has been sent successfully. We will contact you soon.
              </p>
              <button
                onClick={() => {
                  setSubmitted(false)
                  setForm({ name: '', phone: '', projectType: '', callRequestDate: '', callRequestTime: '', message: '', company_website: '' })
                }}
                className="text-primary font-medium hover:underline"
              >
                Submit another request
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} onFocusCapture={warmUpServer} noValidate className="space-y-5">
              {/* Anti-bot honeypot field hidden from human visitors */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="company_website">Company Website</label>
                <input
                  id="company_website"
                  name="company_website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={form.company_website}
                  onChange={handleChange}
                />
              </div>
              <h3 className="text-xl font-bold text-secondary dark:text-white mb-1 transition-colors duration-300">Get a Free Consultation</h3>
              <p className="text-gray-400 dark:text-slate-400 text-sm mb-4 transition-colors duration-300">We'll call you back within 2 hours.</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {/* Name */}
                <div>
                  <label className="block text-sm font-medium text-secondary dark:text-slate-300 mb-1 transition-colors duration-300" htmlFor="name">
                    Full Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="name"
                    name="name"
                    type="text"
                    value={form.name}
                    onChange={handleChange}
                    placeholder="e.g. Ramesh Sharma"
                    className={`w-full border rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition text-secondary dark:text-white ${
                      errors.name ? 'border-red-400 bg-red-50 dark:border-red-400/50 dark:bg-red-900/20' : 'border-gray-200 bg-bg dark:border-white/10 dark:bg-slate-950'
                    }`}
                  />
                  {errors.name && <p className="text-red-500 text-xs mt-1">{errors.name}</p>}
                </div>

                {/* Phone */}
                <div>
                  <label className="block text-sm font-medium text-secondary dark:text-slate-300 mb-1 transition-colors duration-300" htmlFor="phone">
                    Phone Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    value={form.phone}
                    onChange={handleChange}
                    placeholder="e.g. 9876543210"
                    maxLength={10}
                    className={`w-full border rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition text-secondary dark:text-white ${
                      errors.phone ? 'border-red-400 bg-red-50 dark:border-red-400/50 dark:bg-red-900/20' : 'border-gray-200 bg-bg dark:border-white/10 dark:bg-slate-950'
                    }`}
                  />
                  {errors.phone && <p className="text-red-500 text-xs mt-1">{errors.phone}</p>}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {/* Project Type */}
                <div>
                  <label className="block text-sm font-medium text-secondary dark:text-slate-300 mb-1 transition-colors duration-300" htmlFor="projectType">
                    Project Type <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="projectType"
                    name="projectType"
                    type="text"
                    value={form.projectType}
                    onChange={handleChange}
                    placeholder="e.g. Custom ERP, AI Chatbot, Website"
                    className={`w-full border rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition text-secondary dark:text-white ${
                      errors.projectType ? 'border-red-400 bg-red-50 dark:border-red-400/50 dark:bg-red-900/20' : 'border-gray-200 bg-bg dark:border-white/10 dark:bg-slate-950'
                    }`}
                  />
                  {errors.projectType && <p className="text-red-500 text-xs mt-1">{errors.projectType}</p>}
                </div>

                {/* Call Request Time */}
                <div>
                  <label className="block text-sm font-medium text-secondary dark:text-slate-300 mb-1 transition-colors duration-300">
                    Call Request Time <span className="text-red-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      id="callRequestDate"
                      name="callRequestDate"
                      type="date"
                      value={form.callRequestDate}
                      onChange={handleChange}
                      onMouseEnter={(e) => { try { e.target.showPicker() } catch { /* ignore unsupported browsers */ } }}
                      onClick={(e) => { try { e.target.showPicker() } catch { /* ignore unsupported browsers */ } }}
                      className={`w-full border rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition cursor-pointer text-secondary dark:text-white dark:color-scheme-dark ${
                        errors.callRequestTime ? 'border-red-400 bg-red-50 dark:border-red-400/50 dark:bg-red-900/20' : 'border-gray-200 bg-bg dark:border-white/10 dark:bg-slate-950'
                      }`}
                    />
                    <input
                      id="callRequestTime"
                      name="callRequestTime"
                      type="time"
                      value={form.callRequestTime}
                      onChange={handleChange}
                      onMouseEnter={(e) => { try { e.target.showPicker() } catch { /* ignore unsupported browsers */ } }}
                      onClick={(e) => { try { e.target.showPicker() } catch { /* ignore unsupported browsers */ } }}
                      className={`w-full border rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition cursor-pointer text-secondary dark:text-white dark:color-scheme-dark ${
                        errors.callRequestTime ? 'border-red-400 bg-red-50 dark:border-red-400/50 dark:bg-red-900/20' : 'border-gray-200 bg-bg dark:border-white/10 dark:bg-slate-950'
                      }`}
                    />
                  </div>
                  {errors.callRequestTime && <p className="text-red-500 text-xs mt-1">{errors.callRequestTime}</p>}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-secondary dark:text-slate-300 mb-1 transition-colors duration-300" htmlFor="message">
                  Message (Optional)
                </label>
                <textarea
                  id="message"
                  name="message"
                  value={form.message}
                  onChange={handleChange}
                  placeholder="Tell us about your project requirements..."
                  rows={3}
                  className="w-full border rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition border-gray-200 bg-bg dark:border-white/10 dark:bg-slate-950 text-secondary dark:text-white"
                />
              </div>

              {submitError && (
                <p className="text-sm text-red-500">{submitError}</p>
              )}

              <button type="submit" disabled={submitting} className="btn-primary w-full justify-center text-base py-3.5 disabled:opacity-60 disabled:cursor-not-allowed">
                {submitting ? 'Submitting...' : 'Send My Request →'}
              </button>
              {slowNotice && (
                <p className="text-center text-xs text-primary dark:text-sky-400">
                  Waking up server (first request can take ~30 seconds) — please keep this page open...
                </p>
              )}
              <p className="text-center text-xs text-gray-400 dark:text-slate-400 transition-colors duration-300">
                No spam. We'll only contact you regarding your inquiry.
              </p>
            </form>
          )}
        </div>
      </div>
    </section>
  )
}
