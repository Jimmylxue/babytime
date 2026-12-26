import { Navigate, Route, Routes } from 'react-router-dom';
import { getToken } from './auth';
import AdminLayout from './layouts/AdminLayout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Users from './pages/Users';
import UserDetailPage from './pages/UserDetail';
import Babies from './pages/Babies';
import BabyDetailPage from './pages/BabyDetail';
import ActiveUsers from './pages/ActiveUsers';
import Records from './pages/Records';
import PhotoGallery from './pages/PhotoGallery';
import Analytics from './pages/Analytics';
import Milestones from './pages/Milestones';
import Community from './pages/Community';
import MiniApps from './pages/MiniApps';
import ExpenseStats from './pages/ExpenseStats';
import Settings from './pages/Settings';
import Announcements from './pages/Announcements';
import FeatureRequests from './pages/FeatureRequests';
import Subscriptions from './pages/Subscriptions';
import Ops from './pages/Ops';

function RequireAuth({ children }: { children: JSX.Element }) {
	if (!getToken()) {
		return <Navigate to="/login" replace />;
	}
	return children;
}

export default function App() {
	return (
		<Routes>
			<Route path="/login" element={<Login />} />
			<Route
				path="/"
				element={
					<RequireAuth>
						<AdminLayout />
					</RequireAuth>
				}
			>
				<Route index element={<Dashboard />} />
				<Route path="babies" element={<Babies />} />
				<Route path="babies/:id" element={<BabyDetailPage />} />
				<Route path="users" element={<Users />} />
				<Route path="users/:id" element={<UserDetailPage />} />
				<Route path="active-users" element={<ActiveUsers />} />
				<Route path="records" element={<Records />} />
				<Route path="photos" element={<PhotoGallery />} />
				<Route path="analytics" element={<Analytics />} />
				<Route path="milestones" element={<Milestones />} />
				<Route path="community" element={<Community />} />
				<Route path="mini-apps" element={<MiniApps />} />
				<Route path="expense" element={<ExpenseStats />} />
				<Route path="settings" element={<Settings />} />
				<Route path="announcements" element={<Announcements />} />
				<Route path="feature-requests" element={<FeatureRequests />} />
				<Route path="notifications" element={<Subscriptions />} />
				<Route path="ops" element={<Ops />} />
			</Route>
			<Route path="*" element={<Navigate to="/" replace />} />
		</Routes>
	);
}
