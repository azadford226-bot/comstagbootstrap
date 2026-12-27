"use client";

import React, { useState, useCallback, useEffect } from "react";
import { AuthenticatedImage } from "@/components/atoms/authenticated-image";
import Link from "next/link";
import { Plus, Edit2, Trash2, X, Save, Upload, Heart, MessageCircle, Send as SendIcon, Bookmark, Share2 } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { getMediaUrl } from "@/lib/api/media";
import { Post, formatPostDate, getPostExcerpt } from "@/lib/utils/posts";
import {
  createPost, updatePost, deletePost,
  reactToPost, removeReaction,
  getPostComments, addComment,
  type PostComment,
} from "@/lib/api/posts";
import { uploadPostMedia } from "@/lib/api/media";
import { bookmarkItem, unbookmarkItem } from "@/lib/api/social";

interface PostsFeedProps {
  posts: Post[];
  maxPosts?: number;
  showFullContent?: boolean;
  className?: string;
  enableCRUD?: boolean; // Enable create/edit/delete operations
  onUpdate?: () => void; // Callback after CRUD operations
  /** Optional per-post relevance (0–100) for discovery feeds */
  relevanceByPostId?: Record<string, number>;
  /** Post IDs the user already bookmarked (e.g. from dashboard) — avoids empty bookmark state until toggle */
  bookmarkedPostIds?: Set<string>;
  /** Open the create-post form immediately (CRUD mode only). */
  autoOpenComposer?: boolean;
}

export const PostsFeed: React.FC<PostsFeedProps> = ({
  posts,
  maxPosts = 5,
  showFullContent = false,
  className = "",
  enableCRUD = false,
  onUpdate,
  relevanceByPostId,
  bookmarkedPostIds,
  autoOpenComposer = false,
}) => {
  const { toast } = useToast();
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    body: "",
    mediaIds: [] as string[],
  });
  const [originalMediaIds, setOriginalMediaIds] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState("");

  const displayPosts = maxPosts ? posts.slice(0, maxPosts) : posts;

  useEffect(() => {
    if (!enableCRUD || !autoOpenComposer) return;
    const timer = setTimeout(() => setIsAdding(true), 0);
    return () => clearTimeout(timer);
  }, [enableCRUD, autoOpenComposer]);

  const handleAdd = () => {
    setFormData({ body: "", mediaIds: [] });
    setOriginalMediaIds([]);
    setEditingId(null);
    setIsAdding(true);
    setError("");
  };

  const handleEdit = (post: Post) => {
    const postMediaIds = post.mediaIds || [];
    setFormData({ body: post.body, mediaIds: postMediaIds });
    setOriginalMediaIds(postMediaIds);
    setEditingId(post.id);
    setIsAdding(false);
    setError("");
  };

  const handleCancel = () => {
    setIsAdding(false);
    setEditingId(null);
    setFormData({ body: "", mediaIds: [] });
    setOriginalMediaIds([]);
    setError("");
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (formData.mediaIds.length + files.length > 10) {
      setError(
        `Maximum 10 files allowed. You can add ${
          10 - formData.mediaIds.length
        } more.`
      );
      return;
    }

    const invalidFiles = Array.from(files).filter(
      (file) => file.size > 10 * 1024 * 1024
    );
    if (invalidFiles.length > 0) {
      setError("Some files exceed 10MB limit.");
      return;
    }

    setError("");
    setIsUploading(true);

    try {
      const result = await uploadPostMedia(Array.from(files));
      if (result.success && result.data?.mediaIds) {
        setFormData({
          ...formData,
          mediaIds: [...formData.mediaIds, ...result.data.mediaIds],
        });
      } else {
        setError(result.message || "Failed to upload files");
      }
    } catch {
      setError("An error occurred while uploading files");
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemoveMedia = (index: number) => {
    setFormData({
      ...formData,
      mediaIds: formData.mediaIds.filter((_, i) => i !== index),
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      let result;
      
      if (editingId) {
        // Update mode: determine deleted and new media
        const currentMediaIds = formData.mediaIds;
        const deletedMediaIds = originalMediaIds.filter(
          (id) => !currentMediaIds.includes(id)
        );
        const newMediaIds = currentMediaIds.filter(
          (id) => !originalMediaIds.includes(id)
        );

        result = await updatePost(editingId, {
          body: formData.body,
          deletedMediaIds: deletedMediaIds.length > 0 ? deletedMediaIds : undefined,
          newMediaIds: newMediaIds.length > 0 ? newMediaIds : undefined,
        });
      } else {
        // Create mode: all mediaIds are new
        result = await createPost(formData);
      }

      if (!result.success) {
        setError(result.message || "Failed to save post");
        setIsSubmitting(false);
        return;
      }

      handleCancel();
      onUpdate?.();
    } catch {
      setError("An error occurred. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this post?")) return;

    setIsSubmitting(true);
    try {
      const result = await deletePost(id);
      if (result.success) {
        onUpdate?.();
      } else {
        toast(result.message || "Failed to delete post", "error");
      }
    } catch {
      toast("An error occurred while deleting", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (displayPosts.length === 0 && !enableCRUD) {
    return (
      <div className={`text-center py-8 ${className}`}>
        <p className="text-gray-600">No posts available</p>
      </div>
    );
  }

  return (
    <div className={className}>
      {enableCRUD && (
        <>
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold text-primary-dark">Posts</h2>
            {!isAdding && !editingId && (
              <button
                onClick={handleAdd}
                className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary-dark transition-colors"
              >
                <Plus className="w-4 h-4" />
                Create Post
              </button>
            )}
          </div>

          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
              {error}
            </div>
          )}

          {(isAdding || editingId) && (
            <form
              onSubmit={handleSubmit}
              className="mb-6 p-4 border-2 border-primary rounded-lg bg-blue-50"
            >
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Content *
                  </label>
                  <textarea
                    value={formData.body}
                    onChange={(e) =>
                      setFormData({ ...formData, body: e.target.value })
                    }
                    required
                    rows={4}
                    maxLength={2000}
                    className="w-full bg-[#e3e3e3] rounded-[10px] px-5 py-[15px] text-[15px] font-extralight text-text-dark placeholder:text-gray-500 outline-none resize-none"
                    placeholder="Share an update, announcement, or insight..."
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    {formData.body.length}/2000 characters
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-2">
                    Media (Optional)
                  </label>
                  <label className="flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed border-gray-300 rounded-lg hover:border-primary hover:bg-gray-50 cursor-pointer transition-colors">
                    <Upload className="w-5 h-5 text-gray-400" />
                    <span className="text-sm text-gray-600">
                      {isUploading ? "Uploading..." : "Upload Images/Videos"}
                    </span>
                    <input
                      type="file"
                      multiple
                      accept="image/*,video/*"
                      onChange={handleFileChange}
                      disabled={isUploading || isSubmitting}
                      className="hidden"
                    />
                  </label>
                  <p className="text-xs text-gray-500 mt-1">
                    Max 10 files, 10MB each
                  </p>

                  {formData.mediaIds.length > 0 && (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mt-3">
                      {formData.mediaIds.map((mediaId, index) => (
                        <div
                          key={mediaId}
                          className="relative aspect-square bg-gray-200 rounded-lg overflow-hidden group"
                        >
                          <AuthenticatedImage
                            src={getMediaUrl(mediaId)}
                            alt={`Media ${index + 1}`}
                            fill
                            className="object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveMedia(index)}
                            className="absolute top-1 right-1 p-1 bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex gap-3">
                  <button
                    type="submit"
                    disabled={isSubmitting || isUploading || !formData.body}
                    className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary-dark disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                  >
                    <Save className="w-4 h-4" />
                    {isSubmitting ? "Saving..." : editingId ? "Update" : "Post"}
                  </button>
                  <button
                    type="button"
                    onClick={handleCancel}
                    disabled={isSubmitting}
                    className="flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
                  >
                    <X className="w-4 h-4" />
                    Cancel
                  </button>
                </div>
              </div>
            </form>
          )}
        </>
      )}

      {displayPosts.length === 0 ? (
        <p className="text-text-body text-center py-12">
          No posts yet.{" "}
          {enableCRUD &&
            "Create your first post to share updates with your audience!"}
        </p>
      ) : (
        <div className="space-y-4">
          {displayPosts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              showFullContent={showFullContent}
              className={editingId === post.id ? "ring-2 ring-primary" : ""}
              enableCRUD={enableCRUD}
              onEdit={() => handleEdit(post)}
              onDelete={() => handleDelete(post.id)}
              isSubmitting={isSubmitting}
              isEditing={editingId !== null}
              relevanceScore={relevanceByPostId?.[post.id]}
              initialBookmarked={bookmarkedPostIds?.has(post.id) ?? false}
            />
          ))}
        </div>
      )}
    </div>
  );
};

interface PostCardProps {
  post: Post;
  showFullContent?: boolean;
  className?: string;
  enableCRUD?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  isSubmitting?: boolean;
  isEditing?: boolean;
  relevanceScore?: number;
  initialBookmarked?: boolean;
}

export const PostCard: React.FC<PostCardProps> = ({
  post,
  showFullContent = false,
  className = "",
  enableCRUD = false,
  onEdit,
  onDelete,
  isSubmitting = false,
  isEditing = false,
  relevanceScore,
  initialBookmarked = false,
}) => {
  const [liked, setLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(post.reactionsCount || 0);
  const [bookmarkedOverride, setBookmarkedOverride] = useState<{ postId: string; value: boolean } | null>(null);
  const bookmarked =
    bookmarkedOverride && bookmarkedOverride.postId === post.id
      ? bookmarkedOverride.value
      : initialBookmarked;
  const setBookmarked = (value: boolean) => setBookmarkedOverride({ postId: post.id, value });
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [commentsCount, setCommentsCount] = useState(post.commentsCount || 0);
  const [commentText, setCommentText] = useState("");
  const [loadingComments, setLoadingComments] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);

  const handleLike = async () => {
    if (liked) {
      setLiked(false);
      setLikesCount((c) => Math.max(0, c - 1));
      await removeReaction(post.id);
    } else {
      setLiked(true);
      setLikesCount((c) => c + 1);
      await reactToPost(post.id, "LIKE");
    }
  };

  const handleToggleComments = useCallback(async () => {
    if (showComments) {
      setShowComments(false);
      return;
    }
    setShowComments(true);
    setLoadingComments(true);
    const result = await getPostComments(post.id, 0, 50);
    if (result.success && result.data) {
      setComments(result.data.items);
    }
    setLoadingComments(false);
  }, [showComments, post.id]);

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setSubmittingComment(true);
    const result = await addComment(post.id, commentText.trim());
    if (result.success) {
      setCommentText("");
      setCommentsCount((c) => c + 1);
      const refreshed = await getPostComments(post.id, 0, 50);
      if (refreshed.success && refreshed.data) {
        setComments(refreshed.data.items);
      }
    }
    setSubmittingComment(false);
  };

  return (
    <div
      className={`bg-gray-50 p-4 rounded-lg hover:bg-gray-100 transition-colors ${className}`}
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-2 py-1 text-xs font-medium rounded bg-purple-100 text-purple-700">
            Post
          </span>
          {relevanceScore !== undefined && (
            <span
              className="px-2 py-1 text-xs font-medium rounded bg-sky-50 text-sky-800 border border-sky-100"
              title="Fit score (heuristic): 0–100 from industry overlap, engagement, bookmarks, and recency — not semantic AI or a prediction of outcomes."
            >
              Fit score (heuristic) {relevanceScore}
            </span>
          )}
          <span className="text-xs text-gray-500">{formatPostDate(post)}</span>
        </div>
        {enableCRUD && onEdit && onDelete && (
          <div className="flex gap-2">
            <button
              onClick={onEdit}
              disabled={isSubmitting || isEditing}
              className="p-2 text-primary hover:bg-primary hover:text-white rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              title="Edit post"
            >
              <Edit2 className="w-4 h-4" />
            </button>
            <button
              onClick={onDelete}
              disabled={isSubmitting}
              className="p-2 text-red-600 hover:bg-red-600 hover:text-white rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              title="Delete post"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {post.body && (
        <p className="text-sm text-gray-600 mb-3 whitespace-pre-wrap">
          {showFullContent ? post.body : getPostExcerpt(post, 200)}
        </p>
      )}

      {post.mediaIds && post.mediaIds.length > 0 && (
        <div className="grid grid-cols-3 gap-2 mt-3">
          {post.mediaIds.slice(0, 3).map((mediaId, index) => (
            <div
              key={mediaId}
              className="relative aspect-video bg-gray-200 rounded overflow-hidden"
            >
              <AuthenticatedImage
                src={getMediaUrl(mediaId)}
                alt={`Post media ${index + 1}`}
                fill
                className="object-cover"
              />
            </div>
          ))}
          {post.mediaIds.length > 3 && (
            <div className="relative aspect-video bg-gray-200 rounded flex items-center justify-center">
              <span className="text-xs text-gray-600">
                +{post.mediaIds.length - 3}
              </span>
            </div>
          )}
        </div>
      )}

      {post.organizationName && post.organizationId && (
        <div className="mt-3 pt-3 border-t border-gray-200">
          <p className="text-xs text-gray-500">
            By{" "}
            <Link
              href={`/organization/${post.organizationId}`}
              className="font-medium text-primary hover:text-primary-dark hover:underline"
            >
              {post.organizationName}
            </Link>
          </p>
        </div>
      )}

      {/* Reactions & Comments */}
      <div className="mt-3 pt-3 border-t border-gray-200">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-6">
            <button
              onClick={handleLike}
              className={`flex items-center gap-1.5 text-sm transition-colors ${
                liked ? "text-red-500" : "text-gray-500 hover:text-red-500"
              }`}
            >
              <Heart className={`w-4 h-4 ${liked ? "fill-current" : ""}`} />
              <span>{likesCount > 0 ? likesCount : "Like"}</span>
            </button>
            <button
              onClick={handleToggleComments}
              className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-blue-600 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{commentsCount > 0 ? commentsCount : "Comment"}</span>
            </button>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={async () => {
                try {
                  if (bookmarked) {
                    await unbookmarkItem("POST", post.id);
                    setBookmarked(false);
                  } else {
                    await bookmarkItem("POST", post.id);
                    setBookmarked(true);
                  }
                } catch { /* ignore */ }
              }}
              className={`p-1.5 rounded-md transition-colors ${
                bookmarked ? "text-blue-600" : "text-gray-400 hover:text-blue-600"
              }`}
              title={bookmarked ? "Remove bookmark" : "Bookmark this post"}
            >
              <Bookmark className={`w-4 h-4 ${bookmarked ? "fill-current" : ""}`} />
            </button>
            <button
              onClick={() => {
                if (navigator.share) {
                  navigator.share({ title: post.body?.slice(0, 60), url: window.location.href });
                } else {
                  navigator.clipboard.writeText(window.location.href);
                }
              }}
              className="p-1.5 rounded-md text-gray-400 hover:text-gray-600 transition-colors"
              title="Share"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {showComments && (
          <div className="mt-3 space-y-3">
            {loadingComments ? (
              <div className="flex justify-center py-3">
                <div className="w-5 h-5 border-2 border-gray-300 border-t-blue-500 rounded-full animate-spin" />
              </div>
            ) : (
              <>
                {comments.map((c) => (
                  <div key={c.id} className="flex gap-2">
                    <div className="w-7 h-7 rounded-full bg-gray-300 flex items-center justify-center text-xs font-bold text-gray-600 shrink-0">
                      U
                    </div>
                    <div className="bg-white rounded-lg px-3 py-2 text-sm flex-1">
                      <p className="text-gray-700">{c.body}</p>
                      <p className="text-[10px] text-gray-400 mt-1">
                        {new Date(c.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                ))}
                <form onSubmit={handleAddComment} className="flex gap-2">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Write a comment..."
                    className="flex-1 px-3 py-2 text-sm bg-white border border-gray-200 rounded-lg focus:ring-1 focus:ring-blue-400 focus:border-blue-400 outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submittingComment || !commentText.trim()}
                    className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 transition-colors"
                  >
                    <SendIcon className="w-4 h-4" />
                  </button>
                </form>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
