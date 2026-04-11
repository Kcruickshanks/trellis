export interface Project {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProjectModule {
  createProject(userId: string, name: string, description?: string): Promise<Project>;
  getProjects(userId: string): Promise<Project[]>;
  getProject(projectId: string): Promise<Project | null>;
  updateProject(projectId: string, updates: { name?: string; description?: string }): Promise<Project>;
  deleteProject(userId: string, projectId: string): Promise<void>;
  /** Returns the user's default "General" project, creating it if it doesn't exist. */
  getOrCreateDefaultProject(userId: string): Promise<Project>;
}
