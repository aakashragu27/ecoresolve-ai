import { Suspense, useState } from 'react';
import { Link as RouterLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AppBar,
  Avatar,
  BottomNavigation,
  BottomNavigationAction,
  Box,
  Button,
  Container,
  Divider,
  Drawer,
  IconButton,
  LinearProgress,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Toolbar,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddAPhotoIcon from '@mui/icons-material/AddAPhoto';
import ListAltIcon from '@mui/icons-material/ListAlt';
import AccountCircleIcon from '@mui/icons-material/AccountCircle';
import InboxIcon from '@mui/icons-material/Inbox';
import InsightsIcon from '@mui/icons-material/Insights';
import GroupIcon from '@mui/icons-material/Group';
import MenuIcon from '@mui/icons-material/Menu';
import EcoIcon from '@mui/icons-material/Park';
import { isReviewer, useAuth } from '../context/useAuth.js';

const DRAWER_WIDTH = 220;

const CITIZEN_NAV = [
  { to: '/report', label: 'Report', icon: <AddAPhotoIcon /> },
  { to: '/my-reports', label: 'My Reports', icon: <ListAltIcon /> },
];

const REVIEWER_NAV = [
  { to: '/admin', label: 'Queue', icon: <InboxIcon />, exact: true },
  { to: '/admin/analytics', label: 'Analytics', icon: <InsightsIcon /> },
  { to: '/admin/users', label: 'Users', icon: <GroupIcon />, adminOnly: true },
];

function isActive(pathname, item) {
  if (item.exact) return pathname === item.to || pathname.startsWith('/admin/incidents');
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

// One Layout for every page: green AppBar with logo and account menu,
// content in a centred container up to 1100 px.
// Phones: citizens get a bottom navigation bar, reviewers a drawer behind a menu icon.
export default function Layout() {
  const { user, logout } = useAuth();
  const theme = useTheme();
  const isPhone = useMediaQuery(theme.breakpoints.down('md'));
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [menuAnchor, setMenuAnchor] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const reviewer = isReviewer(user);
  const citizen = user?.role === 'citizen';
  const reviewerNav = REVIEWER_NAV.filter((i) => !i.adminOnly || user?.role === 'admin');
  const showDrawer = reviewer;
  const permanentDrawer = showDrawer && !isPhone;
  const showBottomNav = citizen && isPhone;

  function openAccountMenu(e) {
    setMenuAnchor(e.currentTarget);
  }

  function handleLogout() {
    setMenuAnchor(null);
    logout();
    navigate('/');
  }

  const drawerContent = (
    <Box sx={{ width: DRAWER_WIDTH }} role="navigation" aria-label="Reviewer">
      <Toolbar />
      <List>
        {reviewerNav.map((item) => (
          <ListItemButton
            key={item.to}
            component={RouterLink}
            to={item.to}
            selected={isActive(pathname, item)}
            onClick={() => setDrawerOpen(false)}
          >
            <ListItemIcon>{item.icon}</ListItemIcon>
            <ListItemText primary={item.label} />
          </ListItemButton>
        ))}
      </List>
    </Box>
  );

  const bottomValue = CITIZEN_NAV.findIndex((i) => isActive(pathname, i));

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <AppBar position="fixed" sx={{ zIndex: (t) => t.zIndex.drawer + 1 }}>
        <Toolbar>
          {showDrawer && isPhone && (
            <IconButton color="inherit" edge="start" aria-label="Open menu" onClick={() => setDrawerOpen(true)} sx={{ mr: 1 }}>
              <MenuIcon />
            </IconButton>
          )}
          <Box
            component={RouterLink}
            to="/"
            sx={{ display: 'flex', alignItems: 'center', gap: 1, color: 'inherit', textDecoration: 'none', flexGrow: 1 }}
          >
            <EcoIcon aria-hidden="true" />
            <Typography variant="h6" component="span" sx={{ fontWeight: 700 }}>
              EcoResolve AI
            </Typography>
          </Box>

          {citizen && !isPhone &&
            CITIZEN_NAV.map((item) => (
              <Button key={item.to} color="inherit" component={RouterLink} to={item.to} sx={{ mr: 1 }}>
                {item.label}
              </Button>
            ))}

          {user ? (
            <IconButton color="inherit" aria-label="Account menu" onClick={openAccountMenu}>
              <Avatar sx={{ width: 32, height: 32, bgcolor: 'secondary.main', fontSize: 16 }}>
                {user.name.charAt(0).toUpperCase()}
              </Avatar>
            </IconButton>
          ) : (
            <>
              <Button color="inherit" component={RouterLink} to="/login">Log in</Button>
              {!isPhone && (
                <Button color="inherit" variant="outlined" component={RouterLink} to="/register" sx={{ ml: 1 }}>
                  Register
                </Button>
              )}
            </>
          )}
        </Toolbar>
      </AppBar>

      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={() => setMenuAnchor(null)}>
        <Box sx={{ px: 2, py: 1 }}>
          <Typography variant="subtitle2">{user?.name}</Typography>
          <Typography variant="body2" color="text.secondary">{user?.email}</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'capitalize' }}>
            {user?.role}
          </Typography>
        </Box>
        <Divider />
        <MenuItem onClick={handleLogout}>Log out</MenuItem>
      </Menu>

      {showDrawer && (
        <Drawer
          variant={permanentDrawer ? 'permanent' : 'temporary'}
          open={permanentDrawer || drawerOpen}
          onClose={() => setDrawerOpen(false)}
          sx={{ width: permanentDrawer ? DRAWER_WIDTH : 0, flexShrink: 0, '& .MuiDrawer-paper': { width: DRAWER_WIDTH } }}
        >
          {drawerContent}
        </Drawer>
      )}

      <Box component="main" sx={{ flexGrow: 1, minWidth: 0, pb: showBottomNav ? 9 : 4 }}>
        <Toolbar />
        <Container maxWidth={false} sx={{ maxWidth: 1100, py: { xs: 2, md: 4 } }}>
          <Suspense fallback={<LinearProgress aria-label="Loading page" />}>
            <Outlet />
          </Suspense>
        </Container>
      </Box>

      {showBottomNav && (
        <Paper elevation={8} sx={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: (t) => t.zIndex.appBar }}>
          <BottomNavigation showLabels value={bottomValue}>
            {CITIZEN_NAV.map((item) => (
              <BottomNavigationAction key={item.to} label={item.label} icon={item.icon} component={RouterLink} to={item.to} />
            ))}
            <BottomNavigationAction label="Account" icon={<AccountCircleIcon />} onClick={openAccountMenu} />
          </BottomNavigation>
        </Paper>
      )}
    </Box>
  );
}
