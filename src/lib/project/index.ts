import type { Database } from "../db";
import type { Project, ProjectModule } from "./types";

const DEFAULT_PROJECT_NAME = "General";

interface ProjectRow {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

function rowToProject(row: ProjectRow): Project {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

export function createProjectModule(db: Database): ProjectModule {
  async function createProject(
    userId: string,
    name: string,
    description?: string,
  ): Promise<Project> {
    const { data, error } = await db
      .from("projects")
      .insert({
        user_id: userId,
        name,
        description: description ?? null,
      })
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(`Failed to create project: ${error?.message}`);
    }
    return rowToProject(data as ProjectRow);
  }

  async function getProjects(userId: string): Promise<Project[]> {
    const { data, error } = await db
      .from("projects")
      .select("*")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false });

    if (error) {
      throw new Error(`Failed to list projects: ${error.message}`);
    }
    return (data ?? []).map((row) => rowToProject(row as ProjectRow));
  }

  async function getProject(projectId: string): Promise<Project | null> {
    const { data } = await db
      .from("projects")
      .select("*")
      .eq("id", projectId)
      .maybeSingle();

    return data ? rowToProject(data as ProjectRow) : null;
  }

  async function updateProject(
    projectId: string,
    updates: { name?: string; description?: string },
  ): Promise<Project> {
    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (updates.name !== undefined) payload.name = updates.name;
    if (updates.description !== undefined) payload.description = updates.description;

    const { data, error } = await db
      .from("projects")
      .update(payload)
      .eq("id", projectId)
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(`Failed to update project: ${error?.message}`);
    }
    return rowToProject(data as ProjectRow);
  }

  async function deleteProject(userId: string, projectId: string): Promise<void> {
    // Ensure the user's default project exists so we can move conversations there
    const defaultProject = await getOrCreateDefaultProject(userId);

    if (defaultProject.id === projectId) {
      throw new Error("Cannot delete the default project");
    }

    // Move all conversations from the deleted project to the default project
    await db
      .from("conversations")
      .update({ project_id: defaultProject.id })
      .eq("project_id", projectId);

    const { error } = await db
      .from("projects")
      .delete()
      .eq("id", projectId)
      .eq("user_id", userId);

    if (error) {
      throw new Error(`Failed to delete project: ${error.message}`);
    }
  }

  async function getOrCreateDefaultProject(userId: string): Promise<Project> {
    // Look for an existing "General" project
    const { data: existing } = await db
      .from("projects")
      .select("*")
      .eq("user_id", userId)
      .eq("name", DEFAULT_PROJECT_NAME)
      .limit(1)
      .maybeSingle();

    if (existing) {
      return rowToProject(existing as ProjectRow);
    }

    // Create the default project
    return createProject(userId, DEFAULT_PROJECT_NAME);
  }

  return {
    createProject,
    getProjects,
    getProject,
    updateProject,
    deleteProject,
    getOrCreateDefaultProject,
  };
}
