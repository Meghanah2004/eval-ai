// contexts/AuthContext.tsx — Mock-compatible auth context
import { createContext, useState, useEffect, ReactNode, useContext } from 'react';
import apiService from '../services/api';

// Define the shape of the authenticated user
interface User {
  uid: string;
  email: string | null;
  accessToken: string;
}

// Define the shape of the AuthContext
export interface AuthContextType {
  user: User | null;
  signup: (email: string, password: string) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  loading: boolean;
  role: string | null;
}

// Create the context
export const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider = ({ children }: AuthProviderProps) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<string | null>(null);

  // On mount, check for saved session
  useEffect(() => {
    const savedUser = localStorage.getItem('user');
    const savedToken = localStorage.getItem('token');
    const savedRole = localStorage.getItem('role');

    if (savedUser && savedToken) {
      try {
        const parsed = JSON.parse(savedUser);
        apiService.setToken(savedToken);
        setUser(parsed);
        setRole(savedRole);
        
        // Verify token is still valid
        apiService.getMe().then(result => {
          setRole(result.role);
          localStorage.setItem('role', result.role);
        }).catch(() => {
          // Token expired, clear session
          clearSession();
        });
      } catch {
        clearSession();
      }
    }
    setLoading(false);
  }, []);

  const clearSession = () => {
    setUser(null);
    setRole(null);
    apiService.setToken(null);
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    localStorage.removeItem('role');
  };

  const login = async (email: string, password: string) => {
    const result = await apiService.login(email, password);
    const userData: User = {
      uid: result.uid,
      email: result.email,
      accessToken: result.token,
    };
    setUser(userData);
    setRole(result.role);
    apiService.setToken(result.token);
    localStorage.setItem('user', JSON.stringify(userData));
    localStorage.setItem('token', result.token);
    localStorage.setItem('role', result.role);
  };

  const signup = async (email: string, password: string) => {
    const result = await apiService.signup(email, password);
    const userData: User = {
      uid: result.uid,
      email: result.email,
      accessToken: result.token,
    };

    // Setup user profile in backend
    try {
      await apiService.setupUser(result.token);
    } catch (err) {
      console.error('Error setting up user in backend:', err);
    }

    setUser(userData);
    setRole(result.role);
    apiService.setToken(result.token);
    localStorage.setItem('user', JSON.stringify(userData));
    localStorage.setItem('token', result.token);
    localStorage.setItem('role', result.role);
  };

  const logout = async () => {
    clearSession();
  };

  const value: AuthContextType = {
    user,
    role,
    loading,
    login,
    signup,
    logout
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

// Hook to use auth context
export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};