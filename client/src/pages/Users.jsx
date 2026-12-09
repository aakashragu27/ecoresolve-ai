import { useEffect, useState } from 'react';
import {
  Alert,
  Chip,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { changeRole, fetchUsers } from '../api/users.js';
import { readError } from '../api/client.js';
import { useAuth } from '../context/useAuth.js';
import { formatDate } from '../constants/labels.js';

// FR-20: admin changes a user's role between citizen and reviewer
export default function Users() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState(null);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState(null);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      fetchUsers(q).then(setUsers).catch((e) => setMsg({ severity: 'error', text: readError(e).message }));
    }, 300); // wait until typing pauses
    return () => clearTimeout(t);
  }, [q]);

  async function handleRole(u, role) {
    setBusyId(u._id);
    setMsg(null);
    try {
      const updated = await changeRole(u._id, role);
      setUsers((list) => list.map((x) => (x._id === updated._id ? updated : x)));
      setMsg({ severity: 'success', text: `${updated.name} is now a ${updated.role}. They must sign in again to see their new pages.` });
    } catch (e) {
      setMsg({ severity: 'error', text: readError(e).message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <Typography variant="h1" component="h1" gutterBottom>Users</Typography>
      <Stack direction="row" sx={{ mb: 2 }}>
        <TextField size="small" label="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} sx={{ width: 320, maxWidth: '100%' }} />
      </Stack>
      {msg && <Alert severity={msg.severity} sx={{ mb: 2 }}>{msg.text}</Alert>}
      {!users && <Skeleton variant="rounded" height={200} />}
      {users && (
        <TableContainer component={Paper} variant="outlined">
          <Table size="small" aria-label="Users">
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell>
                <TableCell>Email</TableCell>
                <TableCell>Joined</TableCell>
                <TableCell>Role</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {users.map((u) => {
                const locked = u.role === 'admin' || u._id === me?._id;
                return (
                  <TableRow key={u._id}>
                    <TableCell>{u.name}</TableCell>
                    <TableCell>{u.email}</TableCell>
                    <TableCell>{formatDate(u.createdAt)}</TableCell>
                    <TableCell>
                      {locked ? (
                        <Chip size="small" label={u.role === 'admin' ? 'Admin' : u.role} sx={{ textTransform: 'capitalize' }} />
                      ) : (
                        <Select
                          size="small"
                          value={u.role}
                          disabled={busyId === u._id}
                          onChange={(e) => handleRole(u, e.target.value)}
                          inputProps={{ 'aria-label': `Role of ${u.name}` }}
                        >
                          <MenuItem value="citizen">Citizen</MenuItem>
                          <MenuItem value="reviewer">Reviewer</MenuItem>
                        </Select>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </>
  );
}
