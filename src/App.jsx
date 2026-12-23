import './index.css'
import { lazy, Suspense, useEffect } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import { Analytics } from '@vercel/analytics/react'
import Home from './pages/Home'
import HelpAssistFloat from './components/HelpAssistFloat'
import ClickSpark from './components/ClickSpark'

// Lazy-loaded Public Pages
const About = lazy(() => import('./pages/About'))
const PortfolioPage = lazy(() => import('./pages/PortfolioPage'))
const IndustriesPage = lazy(() => import('./pages/IndustriesPage'))
const ContactPage = lazy(() => import('./pages/ContactPage'))
const ServiceDetailsPage = lazy(() => import('./pages/ServiceDetailsPage'))
const CaseStudyMateshwari = lazy(() => import('./pages/CaseStudyMateshwari'))

// Lazy-loaded Admin Portal Routes (excluded from public landing bundle)
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'))
const Dashboard = lazy(() => import('./pages/admin/Dashboard'))
const Clients = lazy(() => import('./pages/admin/Clients'))
const ClientDetail = lazy(() => import('./pages/admin/ClientDetail'))
const Requests = lazy(() => import('./pages/admin/Requests'))
const Leads = lazy(() => import('./pages/admin/Leads'))
const LeadDetail = lazy(() => import('./pages/admin/LeadDetail'))
const AiWorkspace = lazy(() => import('./pages/admin/AiWorkspace'))
const Billing = lazy(() => import('./pages/admin/Billing'))
const Trash = lazy(() => import('./pages/admin/Trash'))

function RouteFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-300 text-sm">
      Loading...
    </div>
  )
}

function ScrollToTop() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (!hash) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    } else {
      setTimeout(() => {
        const element = document.getElementById(hash.replace('#', ''));
        if (element) {
          element.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 100);
    }
  }, [pathname, hash]);

  return null;
}

function App() {
  return (
    <ClickSpark sparkColor="#00AEEF" sparkSize={10} sparkRadius={20} sparkCount={10} duration={400}>
      <ScrollToTop />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/about" element={<About />} />
          <Route path="/portfolio" element={<PortfolioPage />} />
          <Route path="/industries" element={<IndustriesPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/services/:slug" element={<ServiceDetailsPage />} />
          <Route path="/case-studies/mateshwari-industries" element={<CaseStudyMateshwari />} />

          {/* Admin Portal Routes */}
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="clients" element={<Clients />} />
            <Route path="clients/new" element={<ClientDetail />} />
            <Route path="clients/:id" element={<ClientDetail />} />
            <Route path="requests" element={<Requests />} />
            <Route path="leads" element={<Leads />} />
            <Route path="leads/:id" element={<LeadDetail />} />
            <Route path="ai" element={<AiWorkspace />} />
            <Route path="billing" element={<Billing />} />
            <Route path="trash" element={<Trash />} />
          </Route>
        </Routes>
      </Suspense>
      <HelpAssistFloat />
      <Analytics />
    </ClickSpark>
  )
}

export default App
