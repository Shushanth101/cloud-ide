const mongoose = require("mongoose");

const projectSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },

    nameKey: {
      type: String,
      required: true,
      lowercase: true,
      trim: true
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },

    metadata: {
      type: Object,
      default: {
        env: "node"
      }
    }
  },
  { timestamps: true }
);

projectSchema.index(
  { createdBy: 1, nameKey: 1 },
  { unique: true }
);

projectSchema.pre("validate", function () {
  if (this.name) {
    this.nameKey = this.name.toLowerCase().trim();
  }
});

module.exports = mongoose.model("Project", projectSchema);