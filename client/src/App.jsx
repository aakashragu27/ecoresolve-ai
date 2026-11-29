import { lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import NotFound from './pages/NotFound.jsx';

// Signed-in pages load on demand, so the first visit downloads less (NFR-02).
// Leaflet, for example, is only fetched when a map page opens.
const ReportIssue = lazy(() => import('./pages/ReportIssue.jsx'));
const MyReports = lazy(() => import('./pages/MyReports.jsx'));
const IncidentDetail = lazy(() => import('./pages/IncidentDetail.jsx'));
const ReviewerQueue = lazy(() => import('./pages/ReviewerQueue.jsx'));
const ReviewIncident = lazy(() => import('./pages/ReviewIncident.jsx'));
const Analytics = lazy(() => import('./pages/Analytics.jsx'));
const Users = lazy(() => import('./pages/Users.jsx'));

// The 10 routes from "Website design · Pages and routes"
export default function App() {
  return (
    <>
      <Routes>
        <Route element={<Layout />}>
          {/* anyone */}
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          {/* citizen */}
          <Route element={<ProtectedRoute roles={['citizen']} />}>
            <Route path="/report" element={<ReportIssue />} />
            <Route path="/my-reports" element={<MyReports />} />
          </Route>

          {/* owner or reviewer: the API checks ownership */}
          <Route element={<ProtectedRoute />}>
            <Route path="/incidents/:id" element={<IncidentDetail />} />
          </Route>

          {/* reviewer and admin */}
          <Route element={<ProtectedRoute roles={['reviewer', 'admin']} />}>
            <Route path="/admin" element={<ReviewerQueue />} />
            <Route path="/admin/incidents/:id" element={<ReviewIncident />} />
            <Route path="/admin/analytics" element={<Analytics />} />
          </Route>

          {/* admin only */}
          <Route element={<ProtectedRoute roles={['admin']} />}>
            <Route path="/admin/users" element={<Users />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </>
  );
}
