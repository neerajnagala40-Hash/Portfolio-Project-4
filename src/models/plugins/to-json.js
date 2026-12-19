// One JSON shape for every model sent by the API: `id` instead of `_id`,
// no `__v`, and never a password hash, even if one was selected.
export default function toJsonPlugin(schema) {
  schema.set('toJSON', {
    virtuals: false,
    transform: function cleanOutput(doc, ret) {
      ret.id = String(ret._id);
      delete ret._id;
      delete ret.__v;
      delete ret.password;
      return ret;
    }
  });
}
