"use client";

import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Check, X, AlertCircle, RefreshCw } from "lucide-react";
import { ApiClientError, BackendCategory, categoriesApi } from "@/lib/api";

function formatCategoryError(err: unknown): string {
  if (err instanceof ApiClientError) {
    if (err.code === "CATEGORY_NAME_EXISTS" || err.statusCode === 409) {
      return "Category name already exists. Please choose a different name.";
    }
    if (err.code === "EMPTY_CATEGORY_NAME" || err.statusCode === 400) {
      return "Category name cannot be empty.";
    }
    if (err.statusCode === 403) {
      return "Access denied. Admin role is required to manage categories.";
    }
    return err.message || "Category operation failed.";
  }
  return "Category operation failed.";
}

export function AdminCategoriesView() {
  const [categories, setCategories] = useState<BackendCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isDeletingId, setIsDeletingId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let isMounted = true;

    const loadCategories = async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const data = await categoriesApi.list();
        if (isMounted) {
          setCategories(data);
        }
      } catch (err) {
        if (isMounted) {
          setLoadError(formatCategoryError(err));
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadCategories();

    return () => {
      isMounted = false;
    };
  }, [reloadKey]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    const trimmed = newName.trim();
    if (!trimmed) {
      setActionError("Category name cannot be empty.");
      return;
    }

    setIsCreating(true);
    try {
      const created = await categoriesApi.create(trimmed);
      setCategories((prev) => [...prev, created]);
      setNewName("");
    } catch (err) {
      setActionError(formatCategoryError(err));
    } finally {
      setIsCreating(false);
    }
  };

  const startEdit = (cat: BackendCategory) => {
    setActionError(null);
    setConfirmDeleteId(null);
    setEditingId(cat.id);
    setEditingName(cat.name);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditingName("");
  };

  const handleRename = async (categoryId: string) => {
    setActionError(null);
    const trimmed = editingName.trim();
    if (!trimmed) {
      setActionError("Category name cannot be empty.");
      return;
    }

    setIsSavingEdit(true);
    try {
      const updated = await categoriesApi.rename(categoryId, trimmed);
      setCategories((prev) =>
        prev.map((c) => (c.id === categoryId ? updated : c))
      );
      setEditingId(null);
      setEditingName("");
    } catch (err) {
      setActionError(formatCategoryError(err));
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDelete = async (categoryId: string) => {
    setActionError(null);
    setIsDeletingId(categoryId);
    try {
      await categoriesApi.delete(categoryId);
      setCategories((prev) => prev.filter((c) => c.id !== categoryId));
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(formatCategoryError(err));
    } finally {
      setIsDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-base font-semibold text-foreground">
          Create Category
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Add a new course category. Names must be unique.
        </p>
        <form onSubmit={handleCreate} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Data Structures"
            disabled={isCreating}
            className="flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
          <button
            type="submit"
            disabled={isCreating}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            <Plus className="size-4" />
            {isCreating ? "Creating..." : "Add Category"}
          </button>
        </form>
      </div>

      {actionError && (
        <div className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertCircle className="size-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-14 animate-pulse rounded-md border border-border bg-card"
            />
          ))}
        </div>
      ) : loadError ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-5 text-destructive">
          <p className="text-sm font-medium">{loadError}</p>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
          >
            <RefreshCw className="size-3.5" />
            Retry
          </button>
        </div>
      ) : categories.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No categories found. Create one above to get started.
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">ID</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {categories.map((cat) => {
                const isEditing = editingId === cat.id;
                const isConfirmingDelete = confirmDeleteId === cat.id;

                return (
                  <tr key={cat.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-medium text-foreground">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          disabled={isSavingEdit}
                          className="w-full max-w-xs rounded-md border border-border bg-background px-2.5 py-1 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                        />
                      ) : (
                        cat.name
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground font-mono text-xs">
                      {cat.id}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleRename(cat.id)}
                            disabled={isSavingEdit}
                            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                          >
                            <Check className="size-3.5" />
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={cancelEdit}
                            disabled={isSavingEdit}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
                          >
                            <X className="size-3.5" />
                            Cancel
                          </button>
                        </div>
                      ) : isConfirmingDelete ? (
                        <div className="inline-flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">
                            Delete? (Courses keep null category)
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDelete(cat.id)}
                            disabled={isDeletingId === cat.id}
                            className="rounded-md bg-destructive px-2.5 py-1 text-xs font-medium text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
                          >
                            {isDeletingId === cat.id ? "Deleting..." : "Confirm"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEdit(cat)}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
                          >
                            <Pencil className="size-3.5" />
                            Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActionError(null);
                              setEditingId(null);
                              setConfirmDeleteId(cat.id);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1 text-xs font-medium text-destructive hover:bg-destructive/20"
                          >
                            <Trash2 className="size-3.5" />
                            Delete
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
