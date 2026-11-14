import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../firebase/config';

export type UserRole = 'admin' | 'manager' | 'supervisor' | 'salesman' | 'warehouse_supervisor' | 'delivery_team' | 'encoder' | null;

interface AuthContextType {
  currentUser: User | null;
  role: UserRole;
  companyCode: string | null;
  name: string | null;
  photoURL: string | null;
  salesmanId: string | null;
  salesmanType: string | null;
  branch: string | null;
  team: string | null;
  loading: boolean;
  selectedMonth: string;
  setSelectedMonth: (m: string) => void;
}

const AuthContext = createContext<AuthContextType>({
  currentUser: null,
  role: null,
  companyCode: null,
  name: null,
  photoURL: null,
  salesmanId: null,
  salesmanType: null,
  branch: null,
  team: null,
  loading: true,
  selectedMonth: 'current',
  setSelectedMonth: () => {},
});

export const useAuth = () => useContext(AuthContext);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole>(null);
  const [companyCode, setCompanyCode] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [photoURL, setPhotoURL] = useState<string | null>(null);
  const [salesmanId, setSalesmanId] = useState<string | null>(null);
  const [salesmanType, setSalesmanType] = useState<string | null>(null);
  const [branch, setBranch] = useState<string | null>(null);
  const [team, setTeam] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState<string>('current');

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setLoading(true);
      setCurrentUser(user);
      if (user) {
        try {
          // DEMO MODE BYPASS: Hardcode roles based on email
          if (import.meta.env.VITE_DEMO_MODE === 'true') {
            const email = user.email || '';
            let demoRole: UserRole = null;
            if (email.includes('admin')) demoRole = 'admin';
            else if (email.includes('manager')) demoRole = 'manager';
            else if (email.includes('salesman')) demoRole = 'salesman';
            else if (email.includes('supervisor') && !email.includes('warehouse')) demoRole = 'supervisor';
            else if (email.includes('warehouse')) demoRole = 'warehouse_supervisor';
            else if (email.includes('delivery')) demoRole = 'delivery_team';
            else if (email.includes('encoder')) demoRole = 'encoder';

            setRole(demoRole);
            setCompanyCode('DEMO-CPNY-CODE-0000');
            setName(user.displayName || email.split('@')[0]);
            setPhotoURL(user.photoURL || null);
            setSalesmanId(demoRole === 'salesman' ? 'S-DEMO-001' : null);
            setSalesmanType(demoRole === 'salesman' ? 'Ex-Truck' : null);
            setBranch('Demo Branch');
            setTeam(demoRole === 'salesman' || demoRole === 'supervisor' ? 'Team Alpha' : null);
            setLoading(false);
            return;
          }

          // First check Firestore users collection
          const userDoc = await getDoc(doc(db, 'users', user.uid));
          if (userDoc.exists()) {
            const data = userDoc.data();
            setRole((data.role as UserRole) || null);
            setCompanyCode(data.companyCode || null);
            setName(data.name || user.displayName || null);
            setPhotoURL(data.photoURL || user.photoURL || null);
            setSalesmanId(data.salesmanId || null);
            setSalesmanType(data.salesmanType || null);
            setBranch(data.branch || null);
            setTeam(data.team || null);
          } else {
            // Fallback to custom claims
            const tokenResult = await user.getIdTokenResult();
            setRole((tokenResult.claims.role as UserRole) || null);
            setCompanyCode((tokenResult.claims.companyCode as string) || null);
            setName(user.displayName || null);
            setPhotoURL(user.photoURL || null);
            setSalesmanId(null);
            setSalesmanType(null);
            setBranch(null);
            setTeam(null);
          }
        } catch (error) {
          console.error("Error fetching user data:", error);
          setRole(null);
          setCompanyCode(null);
          setName(null);
          setPhotoURL(null);
          setSalesmanId(null);
          setSalesmanType(null);
          setBranch(null);
          setTeam(null);
        }
      } else {
        setRole(null);
        setCompanyCode(null);
        setName(null);
        setPhotoURL(null);
        setSalesmanId(null);
        setSalesmanType(null);
        setBranch(null);
        setTeam(null);
      }
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  return (
    <AuthContext.Provider value={{ currentUser, role, companyCode, name, photoURL, salesmanId, salesmanType, branch, team, loading, selectedMonth, setSelectedMonth }}>
      {children}
    </AuthContext.Provider>
  );
};
