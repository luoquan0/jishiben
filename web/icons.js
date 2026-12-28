import {
  AlignLeft, ArchiveRestore, ArrowDownWideNarrow, ArrowLeft, ArrowUpWideNarrow,
  Bold, BookOpen, CalendarDays, Check, ChevronDown, ChevronRight, ChevronsUpDown,
  CircleAlert, CircleCheck, Clock3, Cloud, CloudCheck, CloudOff, Code, Copy,
  Download, Ellipsis, EllipsisVertical, Eraser, Eye, EyeOff, FilePlus2, FileText,
  Folder, FolderInput, FolderOpen, FolderPlus, Hash, Highlighter, Image, ImageOff,
  Italic, KeyRound, Link2, List, ListChecks, ListFilter, ListOrdered, LockKeyhole,
  Maximize2, Menu, Minimize2, Minus, Moon, NotebookPen, PanelLeftClose, Pencil,
  Pin, PinOff, Plus, Quote, Redo2, RefreshCw, RotateCcw, Rows3, Search, Settings,
  ShieldCheck, SquareCheck, SquarePen, Star, Strikethrough, Sun, Tag, Trash2,
  Type, Underline, Undo2, UnlockKeyhole, Upload, X, createElement,
} from 'lucide'

const icons = {
  AlignLeft, ArchiveRestore, ArrowDownWideNarrow, ArrowLeft, ArrowUpWideNarrow,
  Bold, BookOpen, CalendarDays, Check, ChevronDown, ChevronRight, ChevronsUpDown,
  CircleAlert, CircleCheck, Clock3, Cloud, CloudCheck, CloudOff, Code, Copy,
  Download, Ellipsis, EllipsisVertical, Eraser, Eye, EyeOff, FilePlus2, FileText,
  Folder, FolderInput, FolderOpen, FolderPlus, Hash, Highlighter, Image, ImageOff,
  Italic, KeyRound, Link2, List, ListChecks, ListFilter, ListOrdered, LockKeyhole,
  Maximize2, Menu, Minimize2, Minus, Moon, NotebookPen, PanelLeftClose, Pencil,
  Pin, PinOff, Plus, Quote, Redo2, RefreshCw, RotateCcw, Rows3, Search, Settings,
  ShieldCheck, SquareCheck, SquarePen, Star, Strikethrough, Sun, Tag, Trash2,
  Type, Underline, Undo2, UnlockKeyhole, Upload, X,
}
const cache = new Map()
export function icon(name, size = 18) {
  const id = `${name}:${size}`
  if (!cache.has(id)) {
    const element = createElement(icons[name], { width: size, height: size, 'stroke-width': 1.85, 'aria-hidden': 'true' })
    cache.set(id, element.outerHTML)
  }
  return cache.get(id)
}

export function button(action, label, name, cls = '', size = 18) {
  return `<button type="button" class="icon-button ${cls}" aria-label="${label}" title="${label}" data-action="${action}">${icon(name, size)}</button>`
}

export const escape = (s = '') => String(s).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch])
